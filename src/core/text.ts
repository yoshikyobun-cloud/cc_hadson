/** 検索用の正規化: NFKC・カタカナ→ひらがな・記号/空白除去・小文字化 */
export function norm(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s　［］\[\]（）()＜＞<>・、。,.「」/／]/g, '')
    .toLowerCase();
}

/** "1/2" "1と1/2" "1.5" "½" "2～3" → 数値 */
export function parseAmount(text: string): number | null {
  if (!text) return null;
  let s = text.normalize('NFKC').trim().replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4');
  // 範囲は平均
  const range = s.match(/^([\d./と]+)\s*[~〜～-]\s*([\d./と]+)$/);
  if (range) {
    const a = parseAmount(range[1]);
    const b = parseAmount(range[2]);
    return a != null && b != null ? (a + b) / 2 : null;
  }
  let total = 0;
  const parts = s.split('と');
  for (const p of parts) {
    const frac = p.match(/^(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    if (frac) total += Number(frac[1]) / Number(frac[2]);
    else if (/^\d+(?:\.\d+)?$/.test(p)) total += Number(p);
    else return null;
  }
  return total;
}

export function uid(): string {
  return (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '');
}
