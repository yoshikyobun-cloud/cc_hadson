/// <reference lib="webworker" />
/**
 * SQLite WASM ワーカー。
 * - user.sqlite3: OPFS SAH Pool VFS に永続化（COOP/COEP ヘッダ不要なので GitHub Pages で動作）
 * - foods.sqlite: 成分表（読み取り専用）。起動時に取得してメモリへ展開
 * - foods-detail.sqlite: 詳細成分（初回参照時に遅延ロード）
 */
import sqlite3InitModule, { type Database, type Sqlite3Static } from '@sqlite.org/sqlite-wasm';

type Req =
  | { id: number; op: 'init'; base: string }
  | { id: number; op: 'query'; db: 'user' | 'foods' | 'detail'; sql: string; bind?: unknown[] }
  | { id: number; op: 'tx'; statements: { sql: string; bind?: unknown[] }[] }
  | { id: number; op: 'export' }
  | { id: number; op: 'import'; bytes: Uint8Array };

const USER_DB = '/user.sqlite3';
let sqlite3: Sqlite3Static;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let pool: any = null;
let userDb: Database;
let foodsDb: Database;
let detailDb: Database | null = null;
let base = './';
let persistent = false;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS recipes(id TEXT PRIMARY KEY, title TEXT NOT NULL, category TEXT, search TEXT, kcal REAL, data TEXT NOT NULL, updated_at INTEGER);
CREATE TABLE IF NOT EXISTS images(id TEXT PRIMARY KEY, mime TEXT, w INTEGER, h INTEGER, data BLOB, created_at INTEGER);
CREATE TABLE IF NOT EXISTS menu_items(id TEXT PRIMARY KEY, date TEXT NOT NULL, meal INTEGER NOT NULL, recipe_id TEXT NOT NULL, multiplier REAL NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS menu_items_date ON menu_items(date);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
PRAGMA user_version = 1;
`;

async function fetchBytes(name: string): Promise<Uint8Array> {
  const res = await fetch(new URL(name, new URL(base, self.location.href)));
  if (!res.ok) throw new Error(`${name} の取得に失敗しました (${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

function memDbFrom(bytes: Uint8Array): Database {
  const db = new sqlite3.oo1.DB(':memory:', 'c');
  const p = sqlite3.wasm.allocFromTypedArray(bytes);
  const rc = sqlite3.capi.sqlite3_deserialize(
    db.pointer!, 'main', p, bytes.byteLength, bytes.byteLength,
    sqlite3.capi.SQLITE_DESERIALIZE_FREEONCLOSE | sqlite3.capi.SQLITE_DESERIALIZE_READONLY,
  );
  if (rc) throw new Error(`deserialize failed: ${rc}`);
  return db;
}

function openUser() {
  if (pool) {
    userDb = new pool.OpfsSAHPoolDb(USER_DB);
  } else {
    userDb = new sqlite3.oo1.DB(':memory:', 'c');
  }
  userDb.exec('PRAGMA foreign_keys=ON;');
  userDb.exec(SCHEMA);
}

async function init(b: string) {
  base = b;
  sqlite3 = await sqlite3InitModule();
  try {
    pool = await sqlite3.installOpfsSAHPoolVfs({ name: 'kondate-pool', initialCapacity: 6 });
    persistent = true;
  } catch (e) {
    console.warn('OPFS SAH Pool が利用できません。メモリ上で動作します', e);
    pool = null;
    persistent = false;
  }
  openUser();
  foodsDb = memDbFrom(await fetchBytes('foods.sqlite'));
  const meta = Object.fromEntries(
    foodsDb.exec({ sql: 'SELECT key, value FROM meta', rowMode: 'array', returnValue: 'resultRows' }) as [string, string][],
  );
  return { persistent, meta };
}

async function getDb(name: 'user' | 'foods' | 'detail'): Promise<Database> {
  if (name === 'user') return userDb;
  if (name === 'foods') return foodsDb;
  if (!detailDb) detailDb = memDbFrom(await fetchBytes('foods-detail.sqlite'));
  return detailDb;
}

async function handle(req: Req): Promise<unknown> {
  switch (req.op) {
    case 'init':
      return init(req.base);
    case 'query': {
      const db = await getDb(req.db);
      return db.exec({ sql: req.sql, bind: req.bind as never, rowMode: 'object', returnValue: 'resultRows' });
    }
    case 'tx': {
      userDb.transaction((db) => {
        for (const s of req.statements) db.exec({ sql: s.sql, bind: s.bind as never });
      });
      return null;
    }
    case 'export': {
      if (pool) return pool.exportFile(USER_DB) as Uint8Array;
      return sqlite3.capi.sqlite3_js_db_export(userDb);
    }
    case 'import': {
      // ヘッダ検証
      const head = new TextDecoder().decode(req.bytes.slice(0, 15));
      if (head !== 'SQLite format 3') throw new Error('SQLite データベースファイルではありません');
      userDb.close();
      if (pool) {
        await pool.importDb(USER_DB, req.bytes);
        openUser();
      } else {
        userDb = memDbFrom(req.bytes);
      }
      return null;
    }
  }
}

self.onmessage = async (e: MessageEvent<Req>) => {
  const req = e.data;
  try {
    const result = await handle(req);
    self.postMessage({ id: req.id, ok: true, result });
  } catch (err) {
    self.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};
