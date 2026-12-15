// プロジェクト保存層。外部ライブラリに一切依存しない(CDN障害でもデータを読み書きできるようにするため)。
// セーフモード(必須ライブラリの読み込み失敗時)では既存データの上書きを拒否し、データ破損を防ぐ。
const DB = 'engine-p0', ST = 'kv';
let safeMode = false;
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(ST);
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(ST, mode);
    const rq = fn(t.objectStore(ST));
    t.oncomplete = () => { db.close(); res(rq && rq.result); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}
export const setSafeMode = v => { safeMode = !!v; };
export const isSafeMode = () => safeMode;
export const get = k => tx('readonly', s => s.get(k));
export const keys = () => tx('readonly', s => s.getAllKeys());
export const remove = k => tx('readwrite', s => s.delete(k));
export async function put(k, v, { force = false } = {}) {
  if (safeMode && !force && (await get(k)) !== undefined) throw new Error('セーフモード中のため、既存データ「' + k + '」は上書きできません');
  return tx('readwrite', s => s.put(v, k));
}
