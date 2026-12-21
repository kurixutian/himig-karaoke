import { useEffect, useState } from 'react';
import {
  SSE_EVENTS,
  type NoticeEvent,
  type PlaybackTick,
  type ReactionEvent,
  type RoomState,
  type ScoreCard,
} from '@himig-karaoke/shared';

export interface RoomConnection {
  roomState: RoomState | null;
  connected: boolean;
  latestNotice: NoticeEvent | null;
  latestReaction: ReactionEvent | null;
  latestScoreCard: ScoreCard | null;
  clearNotice: () => void;
  clearScoreCard: () => void;
  setRoomState: (next: RoomState) => void;
}

export function useRoomConnection(
  sessionToken: string | null,
  onUnauthorized?: () => void,
): RoomConnection {
  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [latestNotice, setLatestNotice] = useState<NoticeEvent | null>(null);
  const [latestReaction, setLatestReaction] = useState<ReactionEvent | null>(null);
  const [latestScoreCard, setLatestScoreCard] = useState<ScoreCard | null>(null);

  useEffect(() => {
    if (!sessionToken) {
      setConnected(false);
      return;
    }

    let closed = false;
    const url = `/api/events?token=${encodeURIComponent(sessionToken)}`;
    const es = new EventSource(url);

    es.onopen = () => {
      if (!closed) setConnected(true);
    };

    es.onerror = () => {
      if (!closed) setConnected(false);
      // Verify whether token was revoked/expired (e.g. host restarted or kicked)
      fetch('/api/state', { headers: { Authorization: `Bearer ${sessionToken}` } })
        .then((res) => {
          if (res.status === 401 && !closed) {
            es.close();
            onUnauthorized?.();
          }
        })
        .catch(() => {
          // transient disconnect; EventSource auto-reconnects
        });
    };

    es.addEventListener(SSE_EVENTS.ROOM_STATE, (e) => {
      if (closed) return;
      try {
        const next = JSON.parse((e as MessageEvent<string>).data) as RoomState;
        setRoomState(next);
        setConnected(true);
      } catch {
        // ignore malformed frame
      }
    });

    es.addEventListener(SSE_EVENTS.PLAYBACK_TICK, (e) => {
      if (closed) return;
      try {
        const tick = JSON.parse((e as MessageEvent<string>).data) as PlaybackTick;
        setRoomState((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            playback: {
              ...prev.playback,
              isPlaying: tick.isPlaying,
              positionSec: tick.positionSec,
              durationSec: tick.durationSec,
              updatedAt: tick.updatedAt,
            },
          };
        });
      } catch {
        // ignore
      }
    });

    es.addEventListener(SSE_EVENTS.NOTICE, (e) => {
      if (closed) return;
      try {
        const notice = JSON.parse((e as MessageEvent<string>).data) as NoticeEvent;
        setLatestNotice(notice);
      } catch {
        // ignore
      }
    });

    es.addEventListener(SSE_EVENTS.REACTION, (e) => {
      if (closed) return;
      try {
        const reaction = JSON.parse((e as MessageEvent<string>).data) as ReactionEvent;
        setLatestReaction(reaction);
      } catch {
        // ignore
      }
    });

    es.addEventListener(SSE_EVENTS.SCORE_CARD, (e) => {
      if (closed) return;
      try {
        const card = JSON.parse((e as MessageEvent<string>).data) as ScoreCard;
        setLatestScoreCard(card);
      } catch {
        // ignore
      }
    });

    return () => {
      closed = true;
      es.close();
      setConnected(false);
    };
  }, [sessionToken, onUnauthorized]);

  return {
    roomState,
    connected,
    latestNotice,
    latestReaction,
    latestScoreCard,
    clearNotice: () => setLatestNotice(null),
    clearScoreCard: () => setLatestScoreCard(null),
    setRoomState,
  };
}
