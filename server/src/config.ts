import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_PORT, type CachePolicy } from '@himig-karaoke/shared';

export interface ServerConfig {
  port: number;
  bindIp: string | null;
  mediaDir: string;
  cacheDir: string;
  dataDir: string;
  webDistDir: string;
  adminPin: string | null;
  partyMode: boolean;
  cachePolicy: CachePolicy;
  maxCacheBytes: number;
  appName: string;
}

const DEFAULT_MAX_CACHE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB

function parsePort(raw: string | undefined): number {
  if (!raw) return DEFAULT_PORT;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > 65535) return DEFAULT_PORT;
  return parsed;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const lower = raw.trim().toLowerCase();
  if (lower === '1' || lower === 'true' || lower === 'yes' || lower === 'on') return true;
  if (lower === '0' || lower === 'false' || lower === 'no' || lower === 'off') return false;
  return fallback;
}

function parseCachePolicy(raw: string | undefined): CachePolicy {
  const lower = raw?.trim().toLowerCase();
  if (lower === 'off' || lower === 'auto' || lower === 'on_demand') return lower;
  return 'on_demand';
}

function parseArgValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx !== -1 && idx + 1 < args.length) return args[idx + 1];
  const prefix = `${flag}=`;
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

export function loadConfig(
  argv: string[] = process.argv.slice(2),
  env: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  const moduleDir = resolve(fileURLToPath(import.meta.url), '..');
  const repoRoot = resolve(moduleDir, '../..');

  const port = parsePort(parseArgValue(argv, '--port') ?? env.PORT);
  const bindIp = parseArgValue(argv, '--bind-ip') ?? env.BIND_IP ?? null;
  const mediaDir = resolve(
    parseArgValue(argv, '--media-dir') ?? env.MEDIA_DIR ?? resolve(repoRoot, 'media'),
  );
  const cacheDir = resolve(
    parseArgValue(argv, '--cache-dir') ?? env.CACHE_DIR ?? resolve(repoRoot, 'cache'),
  );
  const dataDir = resolve(
    parseArgValue(argv, '--data-dir') ?? env.DATA_DIR ?? resolve(repoRoot, 'data'),
  );
  const webDistDir = resolve(
    parseArgValue(argv, '--web-dist') ?? env.WEB_DIST_DIR ?? resolve(repoRoot, 'web/dist'),
  );
  const rawPin = parseArgValue(argv, '--admin-pin') ?? env.ADMIN_PIN ?? '';
  const adminPin = rawPin.trim() ? rawPin.trim() : null;
  const partyMode = parseBool(parseArgValue(argv, '--party-mode') ?? env.PARTY_MODE, false);
  const cachePolicy = parseCachePolicy(parseArgValue(argv, '--cache-policy') ?? env.CACHE_POLICY);

  const maxCacheMb = Number(parseArgValue(argv, '--max-cache-mb') ?? env.MAX_CACHE_MB);
  const maxCacheBytes =
    Number.isFinite(maxCacheMb) && maxCacheMb > 0
      ? Math.round(maxCacheMb * 1024 * 1024)
      : DEFAULT_MAX_CACHE_BYTES;

  return {
    port,
    bindIp: bindIp?.trim() || null,
    mediaDir,
    cacheDir,
    dataDir,
    webDistDir,
    adminPin,
    partyMode,
    cachePolicy,
    maxCacheBytes,
    appName: env.APP_NAME?.trim() || 'Himig Karaoke',
  };
}
