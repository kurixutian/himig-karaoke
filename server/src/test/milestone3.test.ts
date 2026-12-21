import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { interleaveFairRotation, pickScoreTagline, type ScoreCard } from '@himig-karaoke/shared';
import { buildAudioFilterArgs } from '../mediaStream.js';
import { RoomStateManager } from '../roomState.js';
import { YouTubeService } from '../youtube.js';

test('interleaveFairRotation round-robins singers while preserving own order', () => {
  const input = [
    { id: 'a1', ownerClientId: 'A' },
    { id: 'a2', ownerClientId: 'A' },
    { id: 'a3', ownerClientId: 'A' },
    { id: 'b1', ownerClientId: 'B' },
    { id: 'c1', ownerClientId: 'C' },
    { id: 'c2', ownerClientId: 'C' },
  ];
  const out = interleaveFairRotation(input).map((i) => i.id);
  assert.deepEqual(out, ['a1', 'b1', 'c1', 'a2', 'c2', 'a3']);
});

test('buildAudioFilterArgs combines multiplex L/R pan with rubberband pitch', () => {
  assert.deepEqual(buildAudioFilterArgs(0, 'both'), []);
  assert.deepEqual(buildAudioFilterArgs(0, 'left'), ['pan=stereo|c0=c0|c1=c0']);
  assert.deepEqual(buildAudioFilterArgs(0, 'right'), ['pan=stereo|c0=c1|c1=c1']);
  const both = buildAudioFilterArgs(2, 'left');
  assert.equal(both.length, 2);
  assert.equal(both[0], 'pan=stereo|c0=c0|c1=c0');
  assert.match(both[1], /^rubberband=pitch=/);
});

test('RoomState emits celebratory score_card only on completion and rate-limits reactions', () => {
  const scores: ScoreCard[] = [];
  const room = new RoomStateManager({
    roomCode: 'K7M2P',
    initialSettings: {
      partyMode: false,
      adminPinEnabled: false,
      cachePolicy: 'on_demand',
      fairRotation: true,
      maxSongsPerGuest: 0,
      showSplashClock: true,
      hideSplashUrl: false,
    },
    callbacks: {
      onStateChange: () => undefined,
      onTick: () => undefined,
      onNotice: () => undefined,
      onReaction: () => undefined,
      onScoreCard: (s) => scores.push(s),
      getConnectedClients: () => 2,
      getCapabilities: () => ({
        youtube: false,
        ffmpeg: true,
        pitchShift: true,
        cache: true,
        localLibrary: true,
        localTrackCount: 0,
        vocalToggle: true,
        androidHost: false,
        mdns: false,
      }),
      getHostUrl: () => 'http://127.0.0.1:8555',
      getRemoteQrUrl: () => 'http://127.0.0.1:8555/remote?code=K7M2P&t=x',
    },
  });

  room.claimPlayer('tv1', 'tv', 'TV', true);
  room.addItem({ source: 'local', trackId: 'loc_1', title: 'First' }, 'A', 'Ana');
  room.addItem({ source: 'local', trackId: 'loc_2', title: 'Second' }, 'A', 'Ana');
  room.addItem({ source: 'local', trackId: 'loc_3', title: 'Third' }, 'B', 'Ben');

  // Natural completion -> score card emitted (78..100)
  room.ended();
  assert.equal(scores.length, 1);
  assert.equal(scores[0].score >= 78 && scores[0].score <= 100, true);
  assert.equal(typeof pickScoreTagline(scores[0].score), 'string');

  // Skip -> no score card
  room.skip();
  assert.equal(scores.length, 1);

  // Per-client reaction cooldown blocks immediate spam
  const r1 = room.sendReaction('clap', 'Ana', 'A');
  const r2 = room.sendReaction('fire', 'Ana', 'A');
  assert.notEqual(r1, 'rate_limited');
  assert.equal(r2, 'rate_limited');
});

test('YouTubeService cache status, single delete, and clearCache work cleanly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'himig-ktv-cache-'));
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'dQw4w9WgXcQ.mp4'), '1234567890');
    writeFileSync(join(dir, 'abcdefghijk.mp4'), '12345');

    const yt = new YouTubeService({
      cacheDir: dir,
      maxCacheBytes: 1024 * 1024,
      hasYtDlp: false,
      hasFfmpeg: false,
      cachePolicy: 'on_demand',
    });

    const initial = yt.getCacheStatus();
    assert.equal(initial.items.length, 2);
    assert.equal(initial.totalBytes, 15);

    assert.equal(yt.deleteCached('dQw4w9WgXcQ'), true);
    assert.equal(yt.getCacheStatus().items.length, 1);
    assert.equal(yt.clearCache(), 1);
    assert.equal(yt.getCacheStatus().items.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
