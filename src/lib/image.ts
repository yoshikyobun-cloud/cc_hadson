/** 画像を 16:9 中央クロップ → 1280×720 の WebP に変換（非対応ブラウザは JPEG） */
export const IMG_W = 1280;
export const IMG_H = 720;

export async function toWebp(file: Blob, quality = 0.82): Promise<{ blob: Blob; w: number; h: number }> {
  const bmp = await createImageBitmap(file);
  const target = IMG_W / IMG_H;
  const srcRatio = bmp.width / bmp.height;
  let sw = bmp.width;
  let sh = bmp.height;
  if (srcRatio > target) sw = Math.round(bmp.height * target);
  else sh = Math.round(bmp.width / target);
  const sx = Math.round((bmp.width - sw) / 2);
  const sy = Math.round((bmp.height - sh) / 2);
  const canvas = document.createElement('canvas');
  canvas.width = IMG_W;
  canvas.height = IMG_H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, sx, sy, sw, sh, 0, 0, IMG_W, IMG_H);
  bmp.close();
  let blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', quality));
  if (!blob || blob.type !== 'image/webp') blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', quality));
  if (!blob) throw new Error('画像の変換に失敗しました');
  return { blob, w: IMG_W, h: IMG_H };
}

/** PDF 埋め込み用に JPEG へ（pdf-lib は WebP 非対応） */
export async function toJpegBytes(blob: Blob, maxW = 1280): Promise<{ bytes: Uint8Array; w: number; h: number }> {
  const bmp = await createImageBitmap(blob);
  const scale = Math.min(1, maxW / bmp.width);
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d')!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const out = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  return { bytes: new Uint8Array(await out!.arrayBuffer()), w, h };
}
