import hbWasmUrl from 'harfbuzzjs/dist/harfbuzz-subset.wasm?url';

/**
 * HarfBuzz (hb-subset) でフォントを使用文字だけにサブセット化する。
 * pdf-lib + fontkit の subset は CJK フォントで字形が欠落するため、事前にこちらで縮小して埋め込む。
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let hb: Promise<any> | null = null;
function load() {
  if (!hb) hb = fetch(hbWasmUrl).then((r) => r.arrayBuffer()).then((b) => WebAssembly.instantiate(b, {})).then((r) => r.instance.exports);
  return hb;
}

export async function subsetFont(font: ArrayBuffer, text: string): Promise<Uint8Array> {
  const x = await load();
  const p = x.malloc(font.byteLength);
  new Uint8Array(x.memory.buffer).set(new Uint8Array(font), p);
  const blob = x.hb_blob_create(p, font.byteLength, 2 /* WRITABLE */, 0, 0);
  const face = x.hb_face_create(blob, 0);
  x.hb_blob_destroy(blob);
  const input = x.hb_subset_input_create_or_fail();
  const set = x.hb_subset_input_unicode_set(input);
  for (const ch of new Set(text)) x.hb_set_add(set, ch.codePointAt(0)!);
  const sub = x.hb_subset_or_fail(face, input);
  x.hb_subset_input_destroy(input);
  if (!sub) {
    x.hb_face_destroy(face);
    x.free(p);
    throw new Error('フォントのサブセット化に失敗しました');
  }
  const res = x.hb_face_reference_blob(sub);
  const off = x.hb_blob_get_data(res, 0);
  const len = x.hb_blob_get_length(res);
  const out = new Uint8Array(x.memory.buffer).slice(off, off + len);
  x.hb_blob_destroy(res);
  x.hb_face_destroy(sub);
  x.hb_face_destroy(face);
  x.free(p);
  return out;
}
