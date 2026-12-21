import type { ReactionEvent, ReactionKind } from '@himig-karaoke/shared';
import { IconClap, IconFlame, IconHeart, IconStar } from './Icons';

function ReactionGlyph({ kind, size = 16 }: { kind: ReactionKind; size?: number }) {
  if (kind === 'clap') return <IconClap size={size} />;
  if (kind === 'heart') return <IconHeart size={size} />;
  if (kind === 'fire') return <IconFlame size={size} />;
  return <IconStar size={size} />;
}

export function ReactionStack({ reactions }: { reactions: ReactionEvent[] }) {
  if (reactions.length === 0) return null;
  return (
    <div className="tv-reaction-stack" aria-live="polite">
      {reactions.map((r) => (
        <div key={r.id} className="meet-reaction-bubble">
          <ReactionGlyph kind={r.kind} size={16} />
          <span>{r.singerName}</span>
        </div>
      ))}
    </div>
  );
}
