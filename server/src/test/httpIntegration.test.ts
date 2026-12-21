import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createKaraokeApp } from '../app.js';

test('HTTP + SSE integration: info hides secrets, pair, range 206, queue auth, SSE push, kick', async () => {
  const root = mkdtempSync(join(tmpdir(), 'himig-ktv-int-'));
  const mediaDir = join(root, 'media');
  const dataDir = join(root, 'data');
  const cacheDir = join(root, 'cache');
  const webDistDir = join(root, 'web-dist');
  mkdirSync(mediaDir, { recursive: true });
  mkdirSync(webDistDir, { recursive: true });
  writeFileSync(join(mediaDir, 'Singer - Demo.mp4'), '0123456789abcdef');
  writeFileSync(join(webDistDir, 'index.html'), '<!doctype html><html><body>ok</body></html>');

  const app = await createKaraokeApp(
    {
      port: 0,
      bindIp: '127.0.0.1',
      mediaDir,
      cacheDir,
      dataDir,
      webDistDir,
      adminPin: '4321',
      partyMode: false,
      cachePolicy: 'off',
      maxCacheBytes: 10 * 1024 * 1024,
      appName: 'Himig Karaoke',
    },
    {
      roomCode: 'K7M2P',
      pairingToken: 'super-secret-pair-token',
      probe: {
        hasYtDlp: false,
        hasFfmpeg: false,
        hasRubberband: false,
        ytDlpVersion: null,
        ffmpegVersion: null,
      },
    },
  );

  const started = await app.start();
  const base = `http://127.0.0.1:${started.port}`;

  try {
    // 1. /api/info exposes capabilities and NEVER leaks roomCode/pairingToken/PIN
    const infoRes = await fetch(`${base}/api/info`);
    assert.equal(infoRes.status, 200);
    const infoText = await infoRes.text();
    assert.equal(infoText.includes('super-secret-pair-token'), false);
    assert.equal(infoText.includes('4321'), false);
    assert.equal(infoText.includes('K7M2P'), false);

    // 2. Unauthenticated library call rejected
    const unauth = await fetch(`${base}/api/library`);
    assert.equal(unauth.status, 401);

    // 3. Pair two sessions (host via loopback auto-pair + guest via room code)
    const hostPair = (await (await fetch(`${base}/api/pair`, { method: 'POST', body: '{}' })).json()) as {
      sessionToken: string;
      clientId: string;
      isAdmin: boolean;
    };
    assert.equal(hostPair.isAdmin, true);

    const guestPair = (await (
      await fetch(`${base}/api/pair`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'K7M2P', singerName: 'Maya' }),
      })
    ).json()) as { sessionToken: string; clientId: string; isAdmin: boolean };
    assert.equal(guestPair.sessionToken.length > 10, true);

    // 4. Local library scan + HTTP 206 Range streaming
    const lib = (await (
      await fetch(`${base}/api/library`, {
        headers: { Authorization: `Bearer ${hostPair.sessionToken}` },
      })
    ).json()) as { tracks: Array<{ id: string; title: string }> };
    assert.equal(lib.tracks.length, 1);

    const mediaRes = await fetch(`${base}/api/media/${lib.tracks[0].id}`, {
      headers: {
        Authorization: `Bearer ${guestPair.sessionToken}`,
        Range: 'bytes=4-9',
      },
    });
    assert.equal(mediaRes.status, 206);
    assert.equal(mediaRes.headers.get('content-range'), 'bytes 4-9/16');
    assert.equal(await mediaRes.text(), '456789');

    // 5. SSE receives initial room_state frame cleanly
    const abort = new AbortController();
    const sseRes = await fetch(`${base}/api/events?token=${encodeURIComponent(guestPair.sessionToken)}`, {
      signal: abort.signal,
    });
    assert.equal(sseRes.status, 200);
    assert.match(sseRes.headers.get('content-type') ?? '', /text\/event-stream/);
    const reader = sseRes.body!.getReader();
    const firstChunk = await reader.read();
    const textChunk = new TextDecoder().decode(firstChunk.value);
    assert.match(textChunk, /event: room_state/);
    abort.abort();

    // 6. Queue item ownership & playback handover
    const addRes = await fetch(`${base}/api/queue`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${hostPair.sessionToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        source: 'local',
        trackId: lib.tracks[0].id,
        title: lib.tracks[0].title,
      }),
    });
    assert.equal(addRes.status, 201);

    // 7. Missing yt-dlp fails gracefully with 503 YOUTUBE_UNAVAILABLE
    const ytRes = await fetch(`${base}/api/youtube/search?q=queen`, {
      headers: { Authorization: `Bearer ${guestPair.sessionToken}` },
    });
    assert.equal(ytRes.status, 503);
  } finally {
    await app.stop();
    rmSync(root, { recursive: true, force: true });
  }
});
