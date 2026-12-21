import { describe, expect, it } from 'vitest';
import { applyHostIncomingMessage } from '../hostRoomActions';
import { createInitialStandaloneState, type StandaloneTrack } from '../webKaraoke';
import { classifyYouTubeError, getSupportedTempoSteps } from '../youtubeApi';

const makeTrack = (id: string, ownerClientId: string): StandaloneTrack => ({
  id,
  source: 'youtube',
  title: `Track ${id}`,
  subtitle: 'Karaoke',
  singerName: ownerClientId,
  ownerClientId,
  videoId: 'abcdefghijk',
  isVideo: true,
  durationSec: 180,
  addedAt: 1000,
});

describe('youtubeApi helpers', () => {
  it('classifies known YouTube IFrame API error codes and unknown fallbacks', () => {
    expect(classifyYouTubeError(2)).toMatchObject({ code: 2, canRetry: false });
    expect(classifyYouTubeError(5)).toMatchObject({ code: 5, canRetry: true });
    expect(classifyYouTubeError(100)).toMatchObject({ code: 100, canRetry: false });
    expect(classifyYouTubeError(101)).toMatchObject({ code: 101, canRetry: false });
    expect(classifyYouTubeError(150)).toMatchObject({ code: 150, canRetry: false });
    expect(classifyYouTubeError(153)).toMatchObject({ code: 153, canRetry: true });
    expect(classifyYouTubeError(999).detail).toContain('999');
  });

  it('returns truthful tempo steps for local vs YouTube tracks', () => {
    expect(getSupportedTempoSteps('local')).toEqual([0.85, 0.9, 0.95, 1, 1.05, 1.1]);
    expect(getSupportedTempoSteps('youtube')).toEqual([0.75, 1, 1.25]);
    expect(getSupportedTempoSteps('youtube', [0.25, 0.5, 0.75, 1, 1.5, 2])).toEqual([0.75, 1]);
    expect(getSupportedTempoSteps('youtube', [2])).toEqual([0.75, 1, 1.25]);
  });
});

describe('host playback command permissions', () => {
  it('enforces owner/host rules for play, pause, seek, and restart', () => {
    const state = {
      ...createInitialStandaloneState('K7M2P'),
      partyMode: false,
      current: makeTrack('cur', 'peerA'),
      isPlaying: true,
      seekSeq: 0,
    };
    const rx = new Map<string, number>();

    // Non-owner guest rejected
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'pause' }, 'peerB', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'play' }, 'peerB', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'seek', positionSec: 42 }, 'peerB', rx).deniedReason).toBeTruthy();
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'restart' }, 'peerB', rx).deniedReason).toBeTruthy();

    // Owner allowed
    const paused = applyHostIncomingMessage(state, { type: 'cmd', command: 'pause' }, 'peerA', rx);
    expect(paused.nextState?.isPlaying).toBe(false);

    const played = applyHostIncomingMessage(
      { ...state, isPlaying: false },
      { type: 'cmd', command: 'play' },
      'peerA',
      rx,
    );
    expect(played.nextState?.isPlaying).toBe(true);

    const sought = applyHostIncomingMessage(state, { type: 'cmd', command: 'seek', positionSec: 42 }, 'peerA', rx);
    expect(sought.nextState?.positionSec).toBe(42);
    expect(sought.nextState?.seekTargetSec).toBe(42);
    expect(sought.nextState?.seekSeq).toBe(1);

    const restarted = applyHostIncomingMessage(sought.nextState!, { type: 'cmd', command: 'restart' }, 'host', rx);
    expect(restarted.nextState?.positionSec).toBe(0);
    expect(restarted.nextState?.seekTargetSec).toBe(0);
    expect(restarted.nextState?.seekSeq).toBe(2);
    expect(restarted.restartVideo).toBe(true);
  });

  it('allows any guest to seek/pause when partyMode is enabled', () => {
    const state = {
      ...createInitialStandaloneState('K7M2P'),
      partyMode: true,
      current: makeTrack('cur', 'peerA'),
      isPlaying: true,
    };
    const rx = new Map<string, number>();

    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'pause' }, 'peerB', rx).nextState?.isPlaying).toBe(false);
    expect(applyHostIncomingMessage(state, { type: 'cmd', command: 'seek', positionSec: 15 }, 'peerB', rx).nextState?.positionSec).toBe(15);
  });
});
