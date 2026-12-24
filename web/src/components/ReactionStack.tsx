import type { ReactionEvent, ReactionKind } from '@himig-karaoke/shared';
import { useEffect, useState } from 'react';
import { capVisibleReactions } from '../lib/roomNotifications';

const EMOJI: Record<ReactionKind, string> = { fire: '🔥', clap: '👏', heart: '❤️', encore: '🎤', laugh: '😂', celebrate: '🎉' };

export function ReactionStack({ reactions }: { reactions: ReactionEvent[] }) {
  const [positions, setPositions] = useState<Record<string, number>>({});
  useEffect(() => {
    setPositions((prev) => {
      const next = { ...prev };
      for (const reaction of reactions) if (next[reaction.id] === undefined) next[reaction.id] = 5 + Math.random() * 90;
      for (const id of Object.keys(next)) if (!reactions.some((r) => r.id === id)) delete next[id];
      return next;
    });
  }, [reactions]);
  if (reactions.length === 0) return null;
  return (
    <div className="tv-reaction-stack" aria-live="off">
      {capVisibleReactions(reactions).map((r) => (
        <div key={r.id} className="meet-reaction-bubble floating-emoji" style={{ left: `${positions[r.id] ?? 50}%` }}>
          <span aria-hidden="true">{EMOJI[r.kind]}</span>
          <span>{r.singerName}</span>
        </div>
      ))}
    </div>
  );
}
