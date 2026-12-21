import assert from 'node:assert/strict';
import test from 'node:test';
import type { NoticeEvent, QueueItem } from '@himig-karaoke/shared';
import { RoomStateManager } from '../roomState.js';

function createRoomHarness() {
  const notices: NoticeEvent[] = [];
  const preResolved: string[] = [];

  const room = new RoomStateManager({
    roomCode: 'K7M2P',
    initialSettings: {
      partyMode: false,
      adminPinEnabled: false,
      cachePolicy: 'on_demand',
      fairRotation: false,
      maxSongsPerGuest: 0,
      showSplashClock: true,
      hideSplashUrl: false,
    },
    callbacks: {
      onStateChange: () => undefined,
      onTick: () => undefined,
      onNotice: (n) => notices.push(n),
      onReaction: () => undefined,
      onPreResolve: (item: QueueItem) => preResolved.push(item.trackId),
      getConnectedClients: () => 2,
      getCapabilities: () => ({
        youtube: true,
        ffmpeg: true,
        pitchShift: true,
        cache: true,
        localLibrary: true,
        localTrackCount: 1,
        vocalToggle: true,
        androidHost: false,
        mdns: false,
      }),
      getHostUrl: () => 'http://192.168.1.5:8555',
      getRemoteQrUrl: () => 'http://192.168.1.5:8555/remote?code=K7M2P&t=abc',
    },
  });

  return { room, notices, preResolved };
}

test('zero active player pauses queue; single-active-player enforces handover', () => {
  const { room, preResolved } = createRoomHarness();

  room.addItem({ source: 'local', trackId: 'loc_1', title: 'Song One' }, 'c1', 'Ana');
  assert.equal(room.getSnapshot().playback.currentItem?.trackId, 'loc_1');
  assert.equal(room.getSnapshot().playback.isPlaying, false);

  // Queueing a YouTube track as Up Next triggers background pre-resolve
  room.addItem({ source: 'youtube', trackId: 'yt_dQw4w9WgXcQ', title: 'Up Next YT' }, 'c2', 'Ben');
  assert.deepEqual(preResolved, ['yt_dQw4w9WgXcQ']);

  // TV claims active player and starts playback
  assert.equal(room.claimPlayer('tv1', 'tv', 'Living Room TV', false), true);
  assert.equal(room.getSnapshot().playback.isPlaying, true);

  // Second screen cannot steal without force=true
  assert.equal(room.claimPlayer('phone1', 'player', 'Phone Player', false), false);
  assert.equal(room.getSnapshot().activePlayer?.clientId, 'tv1');

  // Force handover switches ownership cleanly
  assert.equal(room.claimPlayer('phone1', 'player', 'Phone Player', true), true);
  assert.equal(room.getSnapshot().activePlayer?.clientId, 'phone1');

  // Release pauses playback safely
  room.releasePlayer('phone1');
  assert.equal(room.getSnapshot().activePlayer, null);
  assert.equal(room.getSnapshot().playback.isPlaying, false);
});

test('failed track emits 5-second skip notice with retry/search metadata and advances', () => {
  const { room, notices } = createRoomHarness();
  room.claimPlayer('tv1', 'tv', 'TV', true);
  room.addItem({ source: 'youtube', trackId: 'yt_aaaaaaaaaaa', title: 'Broken Track' }, 'c1', 'Ana');
  room.addItem({ source: 'local', trackId: 'loc_2', title: 'Next Track' }, 'c2', 'Ben');

  room.reportFailure(undefined, 'embed blocked');

  assert.equal(notices.length, 1);
  assert.equal(notices[0].durationMs, 5000);
  assert.equal(notices[0].action, 'retry_or_search');
  assert.equal(notices[0].failedItem?.trackId, 'yt_aaaaaaaaaaa');
  assert.equal(room.getSnapshot().playback.currentItem?.trackId, 'loc_2');
});
