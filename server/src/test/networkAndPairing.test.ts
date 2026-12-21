import assert from 'node:assert/strict';
import test from 'node:test';
import {
  isAllowedClientAddress,
  listSiteLocalInterfaces,
  selectPreferredIp,
} from '../network.js';
import { PairingManager } from '../pairing.js';

test('network interface priority strictly orders eth > wlan > ap > other', () => {
  const listed = listSiteLocalInterfaces({
    ap0: [{ address: '192.168.43.1', netmask: '255.255.255.0', family: 'IPv4', mac: '00', internal: false, cidr: '192.168.43.1/24' }],
    wlan0: [{ address: '192.168.1.25', netmask: '255.255.255.0', family: 'IPv4', mac: '00', internal: false, cidr: '192.168.1.25/24' }],
    eth0: [{ address: '10.0.0.10', netmask: '255.255.255.0', family: 'IPv4', mac: '00', internal: false, cidr: '10.0.0.10/24' }],
    tun0: [{ address: '172.16.0.5', netmask: '255.255.0.0', family: 'IPv4', mac: '00', internal: false, cidr: '172.16.0.5/16' }],
    lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00', internal: true, cidr: '127.0.0.1/8' }],
    pub0: [{ address: '8.8.8.8', netmask: '255.255.255.0', family: 'IPv4', mac: '00', internal: false, cidr: '8.8.8.8/24' }],
  });

  assert.deepEqual(
    listed.map((i) => i.name),
    ['eth0', 'wlan0', 'ap0', 'tun0'],
  );
  assert.equal(selectPreferredIp(listed), '10.0.0.10');
  assert.equal(selectPreferredIp(listed, '192.168.1.25'), '192.168.1.25');
});

test('LAN client filter allows loopback and RFC1918, rejects public IPs', () => {
  assert.equal(isAllowedClientAddress('127.0.0.1'), true);
  assert.equal(isAllowedClientAddress('::1'), true);
  assert.equal(isAllowedClientAddress('::ffff:192.168.1.42'), true);
  assert.equal(isAllowedClientAddress('10.20.30.40'), true);
  assert.equal(isAllowedClientAddress('172.16.5.4'), true);
  assert.equal(isAllowedClientAddress('172.32.0.1'), false);
  assert.equal(isAllowedClientAddress('8.8.8.8'), false);
  assert.equal(isAllowedClientAddress(''), false);
});

test('pairing issues per-device tokens, enforces rate limit, Admin PIN, and targeted kick/ban', () => {
  const pm = new PairingManager({
    adminPin: '2468',
    roomCode: 'K7M2P',
    pairingToken: 'secret-token-xyz',
  });

  const g1 = pm.pair({ code: 'k7m2p', singerName: 'Ana', rawIp: '192.168.1.10' });
  const g2 = pm.pair({ token: 'secret-token-xyz', singerName: 'Ben', rawIp: '192.168.1.11' });
  assert.equal(g1.ok, true);
  assert.equal(g2.ok, true);
  if (!g1.ok || !g2.ok) return;

  assert.notEqual(g1.session.token, g2.session.token);
  assert.equal(g1.session.isAdmin, false);

  assert.equal(pm.unlockAdmin(g1.session.token, '0000'), false);
  assert.equal(pm.unlockAdmin(g1.session.token, '2468'), true);
  assert.equal(pm.verifySession(g1.session.token, '192.168.1.10')?.isAdmin, true);

  // Kick & ban g2 without disconnecting g1
  const kicked = pm.kickClient(g2.session.clientId, true);
  assert.equal(kicked?.clientId, g2.session.clientId);
  assert.equal(pm.verifySession(g2.session.token, '192.168.1.11'), null);
  assert.notEqual(pm.verifySession(g1.session.token, '192.168.1.10'), null);
  const g2Retry = pm.pair({ code: 'K7M2P', rawIp: '192.168.1.11' });
  assert.equal(g2Retry.ok, false);
  if (!g2Retry.ok) assert.equal(g2Retry.reason, 'banned');

  // Rate limit brute-force guesses from a third IP
  let sawRateLimit = false;
  for (let i = 0; i < 20; i++) {
    const attempt = pm.pair({ code: 'WRONG', rawIp: '192.168.1.99' });
    if (!attempt.ok && attempt.reason === 'rate_limited') {
      sawRateLimit = true;
      break;
    }
  }
  assert.equal(sawRateLimit, true);
});
