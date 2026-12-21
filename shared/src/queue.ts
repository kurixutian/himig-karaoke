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
