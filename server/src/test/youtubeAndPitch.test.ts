import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { buildPitchFilterArgs } from '../mediaStream.js';
import { parseYtDlpSearchJson, selectYouTubeFormat, YouTubeService } from '../youtube.js';

test('selectYouTubeFormat prefers H.264 (avc1) + AAC MP4 codecs', () => {
  assert.match(selectYouTubeFormat(true), /avc1/);
  assert.match(selectYouTubeFormat(true), /mp4a/);
  assert.match(selectYouTubeFormat(false), /avc1/);
});

test('parseYtDlpSearchJson extracts valid items and skips malformed lines', () => {
  const raw = [
    JSON.stringify({ id: 'dQw4w9WgXcQ', title: 'Test Karaoke', uploader: 'KaraokeCh', duration: 212 }),
    'not-json',
    JSON.stringify({ id: 'bad', title: 'Invalid ID' }),
  ].join('\n');

  const results = parseYtDlpSearchJson(raw);
  assert.equal(results.length, 1);
  assert.equal(results[0].id, 'yt_dQw4w9WgXcQ');
  assert.equal(results[0].channel, 'KaraokeCh');
  assert.equal(results[0].durationSec, 212);
});

test('YouTubeService degrades gracefully when yt-dlp is missing and dedupes resolves when present', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'himig-ktv-yt-'));
  try {
    const offlineYt = new YouTubeService({
      cacheDir: dir,
      maxCacheBytes: 1024 * 1024,
      hasYtDlp: false,
      hasFfmpeg: false,
      cachePolicy: 'off',
    });
    await assert.rejects(() => offlineYt.search('hello'), /YOUTUBE_UNAVAILABLE/);

    let calls = 0;
    const onlineYt = new YouTubeService({
      cacheDir: dir,
      maxCacheBytes: 1024 * 1024,
      hasYtDlp: true,
      hasFfmpeg: false,
      cachePolicy: 'off',
      runner: async () => {
        calls += 1;
        return 'https://example.invalid/stream.mp4\n';
      },
    });
    const [a, b] = await Promise.all([
      onlineYt.resolve('dQw4w9WgXcQ'),
      onlineYt.resolve('dQw4w9WgXcQ'),
    ]);
    assert.equal(calls, 1);
    assert.equal(a.streamUrl, 'https://example.invalid/stream.mp4');
    assert.equal(b.streamUrl, 'https://example.invalid/stream.mp4');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildPitchFilterArgs emits rubberband ratio for non-zero semitones', () => {
  assert.deepEqual(buildPitchFilterArgs(0), []);
  const up = buildPitchFilterArgs(12); // clamped to +6
  assert.match(up[0], /^rubberband=pitch=1\.41421$/);
});
