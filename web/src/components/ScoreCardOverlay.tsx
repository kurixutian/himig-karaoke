import { useEffect } from 'react';
import { SCORE_CARD_DURATION_MS, type ScoreCard } from '@himig-karaoke/shared';

interface ScoreCardOverlayProps {
  scoreCard: ScoreCard | null;
  onDone: () => void;
}

export function ScoreCardOverlay({ scoreCard, onDone }: ScoreCardOverlayProps) {
  useEffect(() => {
    if (!scoreCard) return;
    const timer = window.setTimeout(onDone, SCORE_CARD_DURATION_MS);
    return () => window.clearTimeout(timer);
  }, [scoreCard, onDone]);

  if (!scoreCard) return null;

  return (
    <div className="score-overlay" role="status" aria-live="polite">
      <div className="score-label">Performance Score</div>
      <div className="score-number">{scoreCard.score}</div>
      <div className="score-singer">{scoreCard.singerName}</div>
      <div className="score-title">{scoreCard.title}</div>
      <div className="score-tagline">{scoreCard.tagline}</div>
    </div>
  );
}
