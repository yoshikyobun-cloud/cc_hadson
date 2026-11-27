type Pending = { resolve: (v: unknown) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();

function getWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ id: number; ok: boolean; result?: unknown; error?: string }>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if (e.data.ok) p.resolve(e.data.result);
    else p.reject(new Error(e.data.error));
  };
  return worker;
}

function call<T>(msg: Record<string, unknown>, transfer: Transferable[] = []): Promise<T> {
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    getWorker().postMessage({ ...msg, id }, transfer);
  });
}

export interface InitResult {
  persistent: boolean;
  meta: Record<string, string>;
}

export const sql = {
  init: () => call<InitResult>({ op: 'init', base: new URL('./', location.href).href }),
  query: <T = Record<string, unknown>>(sqlText: string, bind?: unknown[], db: 'user' | 'foods' | 'detail' = 'user') =>
    call<T[]>({ op: 'query', db, sql: sqlText, bind }),
  tx: (statements: { sql: string; bind?: unknown[] }[]) => call<null>({ op: 'tx', statements }),
  exportDb: () => call<Uint8Array>({ op: 'export' }),
  importDb: (bytes: Uint8Array) => call<null>({ op: 'import', bytes }, [bytes.buffer]),
};
