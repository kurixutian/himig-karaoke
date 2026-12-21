import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  normalizeRoomCode,
  sanitizeSingerName,
  type ClientSummary,
} from '@himig-karaoke/shared';
import { isLoopbackAddress, normalizeIp } from './network.js';

export interface ClientSessionRecord {
  clientId: string;
  token: string;
  singerName: string;
  ip: string;
  isAdmin: boolean;
  isLocalhost: boolean;
  pairedAt: number;
  lastSeenAt: number;
}

interface RateBucket {
  count: number;
  resetAt: number;
}

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_ATTEMPTS = 12;

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function generateRoomCode(): string {
  const bytes = randomBytes(ROOM_CODE_LENGTH);
  let out = '';
  for (let i = 0; i < ROOM_CODE_LENGTH; i++) {
    out += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return out;
}

export class PairingManager {
  readonly roomCode: string;
  readonly pairingToken: string;
  private adminPin: string | null;
  private readonly sessions = new Map<string, ClientSessionRecord>(); // keyed by sessionToken
  private readonly byClientId = new Map<string, ClientSessionRecord>();
  private readonly bannedIps = new Set<string>();
  private readonly rateBuckets = new Map<string, RateBucket>();
  private readonly nowFn: () => number;

  constructor(options: {
    adminPin: string | null;
    roomCode?: string;
    pairingToken?: string;
    nowFn?: () => number;
  }) {
    this.roomCode = options.roomCode ?? generateRoomCode();
    this.pairingToken = options.pairingToken ?? randomBytes(18).toString('hex');
    this.adminPin = options.adminPin;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  get hasAdminPin(): boolean {
    return this.adminPin !== null && this.adminPin.length > 0;
  }

  setAdminPin(pin: string | null): void {
    const clean = pin?.trim() ?? '';
    this.adminPin = clean ? clean : null;
  }

  isIpBanned(rawIp: string | undefined): boolean {
    const ip = normalizeIp(rawIp);
    if (!ip || isLoopbackAddress(ip)) return false;
    return this.bannedIps.has(ip);
  }

  checkRateLimit(rawIp: string | undefined): boolean {
    const ip = normalizeIp(rawIp) || 'unknown';
    const now = this.nowFn();
    const bucket = this.rateBuckets.get(ip);
    if (!bucket || now >= bucket.resetAt) {
      this.rateBuckets.set(ip, { count: 1, resetAt: now + RATE_WINDOW_MS });
      return true;
    }
    if (bucket.count >= RATE_MAX_ATTEMPTS) return false;
    bucket.count += 1;
    return true;
  }

  pair(input: {
    code?: string;
    token?: string;
    singerName?: string;
    rawIp?: string;
  }): { ok: true; session: ClientSessionRecord } | { ok: false; reason: 'banned' | 'rate_limited' | 'invalid' } {
    const ip = normalizeIp(input.rawIp);
    const isLocal = isLoopbackAddress(ip);

    if (this.isIpBanned(ip)) {
      return { ok: false, reason: 'banned' };
    }

    if (!isLocal && !this.checkRateLimit(ip)) {
      return { ok: false, reason: 'rate_limited' };
    }

    const tokenMatch =
      typeof input.token === 'string' &&
      input.token.length > 0 &&
      safeEqualText(input.token.trim(), this.pairingToken);
    const codeMatch =
      typeof input.code === 'string' &&
      normalizeRoomCode(input.code) === this.roomCode;

    if (!tokenMatch && !codeMatch) {
      return { ok: false, reason: 'invalid' };
    }

    return {
      ok: true,
      session: this.createSession(ip, sanitizeSingerName(input.singerName, 'Guest'), isLocal),
    };
  }

  createLocalHostSession(rawIp: string | undefined, label = 'Host Screen'): ClientSessionRecord {
    const ip = normalizeIp(rawIp) || '127.0.0.1';
    return this.createSession(ip, sanitizeSingerName(label, 'Host Screen'), true);
  }

  verifySession(token: string | null, rawIp: string | undefined): ClientSessionRecord | null {
    if (!token) return null;
    const record = this.sessions.get(token);
    if (!record) return null;
    if (this.isIpBanned(rawIp)) return null;
    record.lastSeenAt = this.nowFn();
    return record;
  }

  verifyAdminPin(pin: string): boolean {
    if (!this.adminPin) return false;
    return safeEqualText(pin.trim(), this.adminPin);
  }

  unlockAdmin(token: string, pin: string): boolean {
    const record = this.sessions.get(token);
    if (!record) return false;
    if (record.isLocalhost) return true;
    if (!this.verifyAdminPin(pin)) return false;
    record.isAdmin = true;
    record.lastSeenAt = this.nowFn();
    return true;
  }

  updateSingerName(clientId: string, singerName: string): void {
    const record = this.byClientId.get(clientId);
    if (record) {
      record.singerName = sanitizeSingerName(singerName, record.singerName);
    }
  }

  kickClient(clientId: string, banIp = false): ClientSessionRecord | null {
    const record = this.byClientId.get(clientId);
    if (!record || record.isLocalhost) return null;
    this.byClientId.delete(clientId);
    this.sessions.delete(record.token);
    if (banIp && record.ip && !isLoopbackAddress(record.ip)) {
      this.bannedIps.add(record.ip);
    }
    return record;
  }

  listClients(): ClientSummary[] {
    return Array.from(this.byClientId.values()).map((r) => ({
      clientId: r.clientId,
      singerName: r.singerName,
      ip: r.ip,
      isAdmin: r.isAdmin,
      isLocalhost: r.isLocalhost,
      pairedAt: r.pairedAt,
      lastSeenAt: r.lastSeenAt,
    }));
  }

  get activeSessionCount(): number {
    return this.byClientId.size;
  }

  private createSession(ip: string, singerName: string, isLocalhost: boolean): ClientSessionRecord {
    const now = this.nowFn();
    const record: ClientSessionRecord = {
      clientId: `c_${randomBytes(6).toString('hex')}`,
      token: randomBytes(24).toString('hex'),
      singerName,
      ip,
      isAdmin: isLocalhost,
      isLocalhost,
      pairedAt: now,
      lastSeenAt: now,
    };
    this.sessions.set(record.token, record);
    this.byClientId.set(record.clientId, record);
    return record;
  }
}
