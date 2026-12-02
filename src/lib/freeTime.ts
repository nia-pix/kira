export type Interval = [number, number];

/**
 * 2人の予定（分の区間）から、指定時間帯のうち二人とも空いている区間を返す。
 */
export function commonFreeSlots(
  busyA: Interval[],
  busyB: Interval[],
  { from, to, minLength }: { from: number; to: number; minLength: number },
): Interval[] {
  const busy = [...busyA, ...busyB]
    .map(([s, e]) => [Math.max(s, from), Math.min(e, to)] as Interval)
    .filter(([s, e]) => e > s)
    .sort((a, b) => a[0] - b[0]);
  const free: Interval[] = [];
  let cursor = from;
  for (const [s, e] of busy) {
    if (s > cursor) free.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (to > cursor) free.push([cursor, to]);
  return free.filter(([s, e]) => e - s >= minLength);
}
