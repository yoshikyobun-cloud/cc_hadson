export const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

export function ymd(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}
/** その日を含む週の日曜日 */
export function weekStart(d: Date): Date {
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -d.getDay());
}
export function weekDays(start: Date): Date[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}
/** 年月の既定週: 今日がその月なら今日の週、それ以外は1日を含む週 */
export function defaultWeekOf(year: number, month: number): Date {
  const today = new Date();
  if (today.getFullYear() === year && today.getMonth() + 1 === month) return weekStart(today);
  return weekStart(new Date(year, month - 1, 1));
}
/** 週移動後の「表示年月」: 現在の年月を含んでいれば維持、なければ移動方向側の月へ */
export function monthAfterMove(start: Date, year: number, month: number, dir: 1 | -1): { year: number; month: number } {
  const days = weekDays(start);
  if (days.some((d) => d.getFullYear() === year && d.getMonth() + 1 === month)) return { year, month };
  const pick = dir > 0 ? days[0] : days[6];
  return { year: pick.getFullYear(), month: pick.getMonth() + 1 };
}
export function weeksOfMonth(year: number, month: number): Date[] {
  const out: Date[] = [];
  let s = weekStart(new Date(year, month - 1, 1));
  while (s.getFullYear() < year || (s.getFullYear() === year && s.getMonth() + 1 <= month)) {
    out.push(s);
    s = addDays(s, 7);
    if (s.getMonth() + 1 !== month && s.getDate() > 7) break;
  }
  return out.filter((w) => weekDays(w).some((d) => d.getMonth() + 1 === month));
}
export function isToday(d: Date) {
  return ymd(d) === ymd(new Date());
}
