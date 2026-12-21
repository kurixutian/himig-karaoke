/**
 * Round-robin fair-rotation interleaving so one guest cannot monopolize consecutive slots
 * while preserving the relative order of each singer's own songs.
 */
export function interleaveFairRotation<T extends { ownerClientId: string }>(items: readonly T[]): T[] {
  if (items.length <= 2) return [...items];

  const buckets = new Map<string, T[]>();
  const order: string[] = [];

  for (const item of items) {
    let list = buckets.get(item.ownerClientId);
    if (!list) {
      list = [];
      buckets.set(item.ownerClientId, list);
      order.push(item.ownerClientId);
    }
    list.push(item);
  }

  const out: T[] = [];
  let round = 0;
  let pushed = true;
  while (pushed) {
    pushed = false;
    for (const owner of order) {
      const list = buckets.get(owner);
      if (list && round < list.length) {
        out.push(list[round]);
        pushed = true;
      }
    }
    round += 1;
  }
  return out;
}

const SCORE_TAGLINES: ReadonlyArray<{ min: number; line: string }> = [
  { min: 96, line: 'Standing ovation! Mic drop moment!' },
  { min: 90, line: 'Superstar vocal energy!' },
  { min: 84, line: 'Crowd favorite — awesome run!' },
  { min: 0, line: 'Great vibe — ready for an encore!' },
];

export function pickScoreTagline(score: number): string {
  for (const entry of SCORE_TAGLINES) {
    if (score >= entry.min) return entry.line;
  }
  return 'Great performance!';
}
