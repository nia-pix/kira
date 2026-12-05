/**
 * バイト先ごとの色。相手はバイト先テーブルを読めないので、両方の画面で同じ色になるよう
 * 勤務先の「名前」から決める。名前のハッシュで枠を選び、ぶつかったら次の空き枠へ。
 */
export const HUE_COUNT = 6;

function hash(s: string): number {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return h;
}

export function assignHues(names: Iterable<string>): Map<string, number> {
  const unique = [...new Set([...names].filter(Boolean))].sort((a, b) => hash(a) % HUE_COUNT - (hash(b) % HUE_COUNT) || a.localeCompare(b));
  const used = new Set<number>();
  const out = new Map<string, number>();
  for (const name of unique) {
    let slot = hash(name) % HUE_COUNT;
    for (let i = 0; i < HUE_COUNT && used.has(slot); i++) slot = (slot + 1) % HUE_COUNT;
    used.add(slot);
    out.set(name, slot);
  }
  return out;
}
