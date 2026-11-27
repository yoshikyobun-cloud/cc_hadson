import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { KEY_NUTRIENTS, fmt, toKey } from '../core/nutrients';
import type { Recipe } from '../core/types';
import { allTags, getImageBlob } from '../db/repo';
import { subsetFont } from './fontSubset';
import { toJpegBytes } from './image';

const A4 = { w: 595.28, h: 841.89 };
const STATIC_TEXT = '人分 kcal 栄養価（1人分）材料作り方 栄養価は「日本食品標準成分表（八訂）増補2023年」（文部科学省）をもとに算出した推定値です。無題のレシピ少々ひとつまみ適量適宜大さじ小さじカップ';
const M = 34;
let fontCache: Promise<[ArrayBuffer, ArrayBuffer]> | null = null;
function loadFonts() {
  if (!fontCache) {
    const get = (f: string) => fetch(new URL(`fonts/${f}`, new URL('./', location.href))).then((r) => {
      if (!r.ok) throw new Error('フォントの読み込みに失敗しました');
      return r.arrayBuffer();
    });
    fontCache = Promise.all([get('NotoSansJP-Regular.ttf'), get('NotoSansJP-Bold.ttf')]);
  }
  return fontCache;
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const ch of [...para]) {
      const next = line + ch;
      if (font.widthOfTextAtSize(next, size) > width && line) {
        // 行頭禁則（句読点・閉じ括弧を前の行へ）
        if (/[、。，．）」』！？・ー]/.test(ch)) {
          out.push(next);
          line = '';
          continue;
        }
        out.push(line);
        line = ch;
      } else line = next;
    }
    out.push(line);
  }
  return out;
}

interface Ctx {
  page: PDFPage;
  reg: PDFFont;
  bold: PDFFont;
  s: number;
  draw: boolean;
}

const C = {
  text: rgb(0.11, 0.1, 0.13),
  muted: rgb(0.29, 0.27, 0.31),
  primary: rgb(0.4, 0.31, 0.64),
  container: rgb(0.92, 0.87, 1),
  line: rgb(0.8, 0.77, 0.82),
};

/** レイアウト（draw=false で高さのみ計測） */
function layout(c: Ctx, r: Recipe, thumb: PDFImage | null, stepImgs: (PDFImage | null)[]): number {
  const { page, reg, bold, s } = c;
  const W = A4.w - M * 2;
  let y = A4.h - M;
  const text = (t: string, x: number, yy: number, size: number, font = reg, color = C.text) => {
    if (c.draw) page.drawText(t, { x, y: yy, size, font, color });
  };
  // タイトル
  const titleSize = 22 * s;
  for (const ln of wrap(r.title || '無題のレシピ', bold, titleSize, W)) {
    y -= titleSize * 1.2;
    text(ln, M, y, titleSize, bold, C.text);
  }
  y -= 14 * s;
  const n = toKey(r.nutrition);
  text(`${r.category}　${r.servings}人分　1人分 ${fmt(n.energy, 0)} kcal　${allTags(r).slice(0, 8).join(' / ')}`.slice(0, 120), M, y, 9 * s, reg, C.muted);
  y -= 10 * s;

  // サムネ + 栄養
  const boxTop = y;
  const thumbW = thumb ? W * 0.52 : 0;
  const thumbH = thumb ? (thumbW * 9) / 16 : 0;
  if (thumb && c.draw) page.drawImage(thumb, { x: M, y: y - thumbH, width: thumbW, height: thumbH });
  const nx = thumb ? M + thumbW + 12 * s : M;
  const nw = W - (nx - M);
  const rowH = 15 * s;
  const cols = thumb ? 1 : 2;
  const rows = Math.ceil(KEY_NUTRIENTS.length / cols);
  const nh = 22 * s + rows * rowH + 6 * s;
  if (c.draw) page.drawRectangle({ x: nx, y: y - nh, width: nw, height: nh, color: C.container });
  text('栄養価（1人分）', nx + 8 * s, y - 15 * s, 10 * s, bold, C.primary);
  KEY_NUTRIENTS.forEach((d, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cw = nw / cols;
    const yy = y - 22 * s - (row + 1) * rowH + 4 * s;
    const x0 = nx + col * cw + 8 * s;
    text(d.label, x0, yy, 9 * s);
    const v = `${fmt(n[d.key], d.digits)} ${d.unit}`;
    text(v, x0 + cw - 16 * s - reg.widthOfTextAtSize(v, 9 * s), yy, 9 * s);
  });
  y = boxTop - Math.max(thumbH, nh) - 14 * s;

  // 材料
  text(`材料（${r.servings}人分）`, M, y - 12 * s, 12 * s, bold, C.primary);
  y -= 20 * s;
  const ings = r.ingredients.filter((g) => g.displayName.trim());
  const ingCols = ings.length > 8 ? 2 : 1;
  const icw = W / ingCols;
  const ih = 13 * s;
  const perCol = Math.ceil(ings.length / ingCols);
  ings.forEach((g, i) => {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    const x0 = M + col * icw;
    const yy = y - (row + 1) * ih;
    const amount = ['少々', 'ひとつまみ', '適量', '適宜'].includes(g.unit) ? g.unit : ['大さじ', '小さじ', 'カップ'].includes(g.unit) ? `${g.unit}${g.amountText}` : `${g.amountText}${g.unit}`;
    text(g.displayName, x0 + 4 * s, yy, 9.5 * s);
    text(amount, x0 + icw - 14 * s - reg.widthOfTextAtSize(amount, 9.5 * s), yy, 9.5 * s, reg, C.muted);
    if (c.draw) page.drawLine({ start: { x: x0 + 4 * s, y: yy - 3 * s }, end: { x: x0 + icw - 14 * s, y: yy - 3 * s }, thickness: 0.4, color: C.line });
  });
  y -= perCol * ih + 14 * s;

  // 手順
  text('作り方', M, y - 12 * s, 12 * s, bold, C.primary);
  y -= 22 * s;
  const steps = r.steps.filter((st) => st.text.trim() || st.imageId);
  steps.forEach((st, i) => {
    const img = stepImgs[r.steps.indexOf(st)];
    const iw = img ? 118 * s : 0;
    const ih2 = img ? (iw * 9) / 16 : 0;
    const tx = M + 24 * s;
    const tw = W - 24 * s - (img ? iw + 10 * s : 0);
    const fs = 9.5 * s;
    const lines = wrap(st.text, reg, fs, tw);
    const th = lines.length * fs * 1.5;
    const h = Math.max(th, ih2, 18 * s);
    if (c.draw) {
      page.drawCircle({ x: M + 9 * s, y: y - 7 * s, size: 9 * s, color: C.primary });
      const num = String(i + 1);
      page.drawText(num, { x: M + 9 * s - bold.widthOfTextAtSize(num, 10 * s) / 2, y: y - 10.5 * s, size: 10 * s, font: bold, color: rgb(1, 1, 1) });
      lines.forEach((ln, k) => page.drawText(ln, { x: tx, y: y - fs - k * fs * 1.5 + 1, size: fs, font: reg, color: C.text }));
      if (img) page.drawImage(img, { x: M + W - iw, y: y - ih2, width: iw, height: ih2 });
    }
    y -= h + 10 * s;
  });
  // フッター
  const foot = '栄養価は「日本食品標準成分表（八訂）増補2023年」（文部科学省）をもとに算出した推定値です。';
  if (c.draw) page.drawText(foot, { x: M, y: M - 14, size: 7, font: reg, color: C.muted });
  return A4.h - M - y;
}

/** A4縦1枚に収まるよう縮小率を調整して PDF を生成 */
export async function recipePdf(r: Recipe): Promise<Blob> {
  const [regBytes, boldBytes] = await loadFonts();
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(r.title);
  doc.setCreator('こんだて帖');
  // PDF 内で使う全文字（レシピ本文 + 固定ラベル + 英数字）
  const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('');
  const chars = JSON.stringify(r) + KEY_NUTRIENTS.map((d) => d.label + d.unit).join('') + STATIC_TEXT + ascii + '０１２３４５６７８９、。・（）／　';
  const [regSub, boldSub] = await Promise.all([subsetFont(regBytes, chars), subsetFont(boldBytes, chars)]);
  const reg = await doc.embedFont(regSub, { subset: false, features: { locl: false } });
  const bold = await doc.embedFont(boldSub, { subset: false, features: { locl: false } });
  const embed = async (id?: string | null) => {
    if (!id) return null;
    const b = await getImageBlob(id);
    if (!b) return null;
    const j = await toJpegBytes(b, 960);
    return doc.embedJpg(j.bytes);
  };
  const thumb = await embed(r.thumbImageId);
  const stepImgs = await Promise.all(r.steps.map((st) => embed(st.imageId)));
  const page = doc.addPage([A4.w, A4.h]);
  const avail = A4.h - M * 2 - 6;
  let s = 1;
  let withPhotos = true;
  for (;;) {
    const h = layout({ page, reg, bold, s, draw: false }, r, thumb, withPhotos ? stepImgs : []);
    if (h <= avail) break;
    if (s > 0.62) s -= 0.04;
    else if (withPhotos) {
      withPhotos = false;
      s = 0.9;
    } else break;
  }
  layout({ page, reg, bold, s, draw: true }, r, thumb, withPhotos ? stepImgs : []);
  const bytes = await doc.save();
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}

export { download } from './download';
