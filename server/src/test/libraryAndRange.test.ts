import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { parseByteRange } from '@himig-karaoke/shared';
import { LocalLibrary } from '../library.js';
import { isPathInside } from '../mime.js';

test('parseByteRange handles standard, open-ended, suffix, and invalid ranges', () => {
  assert.deepEqual(parseByteRange('bytes=0-9', 100), { start: 0, end: 9, length: 10 });
  assert.deepEqual(parseByteRange('bytes=50-', 100), { start: 50, end: 99, length: 50 });
  assert.deepEqual(parseByteRange('bytes=-10', 100), { start: 90, end: 99, length: 10 });
  assert.equal(parseByteRange('bytes=150-200', 100), 'invalid');
  assert.equal(parseByteRange('bytes=20-10', 100), 'invalid');
  assert.equal(parseByteRange(undefined, 100), null);
});

test('LocalLibrary scans supported files and preserves 5-digit songbook numbers across rescans', () => {
  const root = mkdtempSync(join(tmpdir(), 'himig-ktv-lib-'));
  try {
    const mediaDir = join(root, 'media');
    const dataDir = join(root, 'data');
    const lib = new LocalLibrary(mediaDir, dataDir);
    lib.scan(); // creates mediaDir

    writeFileSync(join(mediaDir, 'Queen - Bohemian Rhapsody.mp4'), 'video-bytes-1234567890');
    writeFileSync(join(mediaDir, 'ignore.txt'), 'not media');
    const first = lib.scan();
    assert.equal(first.length, 1);
    assert.equal(first[0].artist, 'Queen');
    assert.equal(first[0].title, 'Bohemian Rhapsody');
    assert.equal(first[0].songbookNumber, '10001');

    // Add a second song and verify the first keeps #10001
    writeFileSync(join(mediaDir, 'Adele - Hello.mp3'), 'audio-bytes');
    const second = lib.scan();
    assert.equal(second.length, 2);
    const queen = second.find((t) => t.title === 'Bohemian Rhapsody');
    const adele = second.find((t) => t.title === 'Hello');
    assert.equal(queen?.songbookNumber, '10001');
    assert.equal(adele?.songbookNumber, '10002');
    assert.equal(lib.list('10001').tracks[0]?.title, 'Bohemian Rhapsody');

    // Path containment guard blocks traversal
    assert.equal(isPathInside(mediaDir, join(mediaDir, '../secret.txt')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
