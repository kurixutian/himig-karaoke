import os from 'node:os';
import type { NetworkInterfaceInfo } from '@himig-karaoke/shared';

function classifyInterface(name: string): {
  kind: NetworkInterfaceInfo['kind'];
  priority: number;
} {
  const lower = name.toLowerCase();
  // Priority strictly follows: eth > wlan > ap > other
  if (lower.startsWith('eth') || lower.startsWith('en') || lower.startsWith('em')) {
    return { kind: 'eth', priority: 0 };
  }
  if (lower.startsWith('wlan') || lower.startsWith('wi-fi') || lower.startsWith('wl')) {
    return { kind: 'wlan', priority: 1 };
  }
  if (lower.startsWith('ap') || lower.startsWith('swlan') || lower.startsWith('hotspot')) {
    return { kind: 'ap', priority: 2 };
  }
  return { kind: 'other', priority: 3 };
}

export function normalizeIp(raw: string | undefined): string {
  if (!raw) return '';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

export function isLoopbackAddress(raw: string | undefined): boolean {
  const ip = normalizeIp(raw);
  if (!ip) return false;
  if (ip === '::1' || ip === 'localhost') return true;
  if (ip.startsWith('127.')) return true;
  return false;
}

export function isSiteLocalIpv4(raw: string | undefined): boolean {
  const ip = normalizeIp(raw);
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return false;
  }
  const [a, b] = parts;
  if (a === 10) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

export function isAllowedClientAddress(raw: string | undefined): boolean {
  return isLoopbackAddress(raw) || isSiteLocalIpv4(raw);
}

export function listSiteLocalInterfaces(
  map: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces(),
): NetworkInterfaceInfo[] {
  const result: NetworkInterfaceInfo[] = [];

  for (const [name, infos] of Object.entries(map)) {
    if (!infos) continue;
    for (const info of infos) {
      const isV4 = info.family === 'IPv4' || (info.family as unknown) === 4;
      if (!isV4 || info.internal) continue;
      if (!isSiteLocalIpv4(info.address)) continue;

      const { kind, priority } = classifyInterface(name);
      result.push({ name, address: info.address, priority, kind });
    }
  }

  result.sort((a, b) => a.priority - b.priority || a.name.localeCompare(b.name));
  return result;
}

export function selectPreferredIp(
  interfaces: NetworkInterfaceInfo[],
  requestedIp?: string | null,
): string {
  if (requestedIp) {
    if (isLoopbackAddress(requestedIp)) return normalizeIp(requestedIp);
    const match = interfaces.find((i) => i.address === requestedIp);
    if (match) return match.address;
  }
  return interfaces[0]?.address ?? '127.0.0.1';
}
