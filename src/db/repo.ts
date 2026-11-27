import { buildFoodDB, calcRecipe, detectEatBroth, type FoodDB } from '../core/calc';
import { autoTags, guessCategory } from '../core/tags';
import { norm, uid } from '../core/text';
import type { Category, Food, Meal, MenuItem, Recipe } from '../core/types';
import { sql } from './client';

// ---- 変更通知 ----
type Topic = 'recipes' | 'menu' | 'settings' | 'images';
const listeners = new Set<(t: Topic) => void>();
export function subscribe(fn: (t: Topic) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function notify(t: Topic) {
  for (const fn of listeners) fn(t);
}

// ---- 成分表 ----
const META_COLS = new Set(['code', 'grp', 'idx', 'name', 'base', 'method', 'wcr', 'wcr_batter', 'note', 'REFUSE']);
export async function loadFoods(version: string): Promise<FoodDB> {
  const rows = await sql.query('SELECT * FROM foods', [], 'foods');
  const foods: Food[] = rows.map((r) => {
    const v: Record<string, number | null> = {};
    for (const [k, x] of Object.entries(r)) if (!META_COLS.has(k)) v[k] = x as number | null;
    return {
      code: r.code as string, grp: r.grp as string, name: r.name as string, base: r.base as string,
      method: (r.method as string) ?? '', refuse: (r.REFUSE as number) ?? 0, wcr: (r.wcr as number | null) ?? null, v,
    };
  });
  return buildFoodDB(foods, version);
}

export interface ComponentDef {
  tbl: string;
  comp: string;
  col: string;
  label: string;
  unit: string;
  ord: number;
}
let compCache: { comps: ComponentDef[]; tables: { tbl: string; title: string }[] } | null = null;
export async function components() {
  if (!compCache) {
    const comps = await sql.query<ComponentDef>('SELECT * FROM components ORDER BY tbl, ord', [], 'foods');
    const tables = await sql.query<{ tbl: string; title: string }>('SELECT * FROM tables', [], 'foods');
    compCache = { comps, tables };
  }
  return compCache;
}
export async function foodDetail(code: string): Promise<Record<string, Record<string, string | number>>> {
  const rows = await sql.query<{ tbl: string; data: string }>('SELECT tbl, data FROM detail WHERE code = ?', [code], 'detail');
  return Object.fromEntries(rows.map((r) => [r.tbl, JSON.parse(r.data)]));
}

// ---- 設定 ----
export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const rows = await sql.query<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key]);
  return rows[0] ? (JSON.parse(rows[0].value) as T) : fallback;
}
export async function setSetting(key: string, value: unknown) {
  await sql.query('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
  notify('settings');
}

// ---- レシピ ----
export function newRecipe(title = ''): Recipe {
  const now = Date.now();
  return {
    id: uid(), title, servings: 2, category: 'その他', categoryAuto: true, eatBroth: false, eatBrothAuto: true,
    ingredients: [], steps: [{ text: '' }], thumbImageId: null, manualTags: [], suppressedTags: [], autoTags: [],
    nutrition: null, nutritionVersion: null, createdAt: now, updatedAt: now,
  };
}

/** 自動判定項目と栄養を再計算 */
export function finalizeRecipe(r: Recipe, db: FoodDB): Recipe {
  const out: Recipe = { ...r, steps: r.steps.slice(0, 6) };
  if (out.eatBrothAuto) out.eatBroth = detectEatBroth(out.title, out.manualTags);
  let calc = calcRecipe(out, db);
  if (out.categoryAuto) out.category = guessCategory(out.title, calc, out.servings);
  if (out.eatBrothAuto) {
    const eb = detectEatBroth(out.title, [...out.manualTags, out.category === '汁物' ? '汁' : '']);
    if (eb !== out.eatBroth) {
      out.eatBroth = eb;
      calc = calcRecipe(out, db);
    }
  }
  out.autoTags = autoTags(out, calc).filter((t) => !out.suppressedTags.includes(t));
  out.nutrition = calc.perServing;
  out.nutritionVersion = db.version;
  return out;
}

export function allTags(r: Recipe): string[] {
  return [...new Set([...r.autoTags, ...r.manualTags])];
}

export async function saveRecipe(r: Recipe, db: FoodDB): Promise<Recipe> {
  const f = finalizeRecipe({ ...r, updatedAt: Date.now() }, db);
  const search = norm([f.title, ...allTags(f), ...f.ingredients.map((i) => i.displayName)].join(' '));
  await sql.query(
    `INSERT INTO recipes(id, title, category, search, kcal, data, updated_at) VALUES(?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET title=excluded.title, category=excluded.category, search=excluded.search,
     kcal=excluded.kcal, data=excluded.data, updated_at=excluded.updated_at`,
    [f.id, f.title, f.category, search, f.nutrition?.ENERC_KCAL ?? 0, JSON.stringify(f), f.updatedAt],
  );
  notify('recipes');
  return f;
}

export async function getRecipe(id: string): Promise<Recipe | null> {
  const rows = await sql.query<{ data: string }>('SELECT data FROM recipes WHERE id = ?', [id]);
  return rows[0] ? (JSON.parse(rows[0].data) as Recipe) : null;
}

export async function listRecipes(q = '', category: Category | '' = ''): Promise<Recipe[]> {
  const where: string[] = [];
  const bind: unknown[] = [];
  for (const w of q.split(/[\s　]+/).map(norm).filter(Boolean)) {
    where.push('search LIKE ?');
    bind.push(`%${w}%`);
  }
  if (category) {
    where.push('category = ?');
    bind.push(category);
  }
  const rows = await sql.query<{ data: string }>(
    `SELECT data FROM recipes ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY updated_at DESC`,
    bind,
  );
  return rows.map((r) => JSON.parse(r.data) as Recipe);
}

export async function deleteRecipe(r: Recipe) {
  const imgs = [r.thumbImageId, ...r.steps.map((s) => s.imageId)].filter(Boolean) as string[];
  await sql.tx([
    { sql: 'DELETE FROM menu_items WHERE recipe_id = ?', bind: [r.id] },
    { sql: 'DELETE FROM recipes WHERE id = ?', bind: [r.id] },
    ...imgs.map((id) => ({ sql: 'DELETE FROM images WHERE id = ?', bind: [id] })),
  ]);
  notify('recipes');
  notify('menu');
}

/** 成分表のバージョンが変わったレシピの栄養を再計算 */
export async function refreshStaleRecipes(db: FoodDB) {
  const all = await listRecipes();
  const stale = all.filter((r) => r.nutritionVersion !== db.version);
  for (const r of stale) await saveRecipe(r, db);
  return stale.length;
}

// ---- 画像 ----
const urlCache = new Map<string, string>();
export async function putImage(blob: Blob, w: number, h: number): Promise<string> {
  const id = uid();
  const bytes = new Uint8Array(await blob.arrayBuffer());
  await sql.query('INSERT INTO images(id, mime, w, h, data, created_at) VALUES(?,?,?,?,?,?)', [id, blob.type, w, h, bytes, Date.now()]);
  urlCache.set(id, URL.createObjectURL(blob));
  return id;
}
export async function getImageBlob(id: string): Promise<Blob | null> {
  const rows = await sql.query<{ mime: string; data: Uint8Array }>('SELECT mime, data FROM images WHERE id = ?', [id]);
  if (!rows[0]) return null;
  return new Blob([rows[0].data as BlobPart], { type: rows[0].mime });
}
export async function imageUrl(id: string): Promise<string | null> {
  const hit = urlCache.get(id);
  if (hit) return hit;
  const b = await getImageBlob(id);
  if (!b) return null;
  const u = URL.createObjectURL(b);
  urlCache.set(id, u);
  return u;
}
export async function deleteImage(id: string) {
  await sql.query('DELETE FROM images WHERE id = ?', [id]);
  const u = urlCache.get(id);
  if (u) URL.revokeObjectURL(u);
  urlCache.delete(id);
}

// ---- 献立 ----
export async function menuInRange(start: string, end: string): Promise<MenuItem[]> {
  return sql.query<MenuItem>(
    'SELECT id, date, meal, recipe_id AS recipeId, multiplier, sort FROM menu_items WHERE date BETWEEN ? AND ? ORDER BY date, meal, sort',
    [start, end],
  );
}
export async function addMenuItem(date: string, meal: Meal, recipeId: string, multiplier = 1) {
  const rows = await sql.query<{ m: number | null }>('SELECT MAX(sort) AS m FROM menu_items WHERE date = ? AND meal = ?', [date, meal]);
  await sql.query('INSERT INTO menu_items(id, date, meal, recipe_id, multiplier, sort) VALUES(?,?,?,?,?,?)', [
    uid(), date, meal, recipeId, multiplier, (rows[0]?.m ?? -1) + 1,
  ]);
  notify('menu');
}
export async function updateMenuItem(id: string, patch: { multiplier?: number; recipeId?: string }) {
  if (patch.multiplier != null) await sql.query('UPDATE menu_items SET multiplier = ? WHERE id = ?', [patch.multiplier, id]);
  if (patch.recipeId) await sql.query('UPDATE menu_items SET recipe_id = ? WHERE id = ?', [patch.recipeId, id]);
  notify('menu');
}
export async function removeMenuItem(id: string) {
  await sql.query('DELETE FROM menu_items WHERE id = ?', [id]);
  notify('menu');
}

// ---- バックアップ ----
export async function exportBackup(): Promise<Blob> {
  const bytes = await sql.exportDb();
  return new Blob([bytes as BlobPart], { type: 'application/vnd.sqlite3' });
}
export async function importBackup(file: File) {
  await sql.importDb(new Uint8Array(await file.arrayBuffer()));
  urlCache.clear();
  notify('recipes');
  notify('menu');
  notify('settings');
}
