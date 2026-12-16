// プロジェクト保存層(IndexedDB・外部ライブラリ非依存)。複数プロジェクト+アセット実体を保持する。
// 保存は1トランザクションで原子的に行い、一定間隔ごとに直前の状態をバックアップとして残す。
const DB = 'engine-projects', VER = 1, BACKUP_INTERVAL = 5 * 60 * 1000;
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); tx.onabort = () => rej(tx.error || new Error('保存が中断されました')); });
const copy = x => JSON.parse(JSON.stringify(x));

export class ProjectStore {
  constructor(factory = globalThis.indexedDB) { this.f = factory; this.db = null; }
  async open() {
    if (this.db) return this.db;
    if (!this.f) throw new Error('このブラウザではIndexedDBが使えません');
    this.db = await new Promise((res, rej) => {
      const r = this.f.open(DB, VER);
      r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('meta', { keyPath: 'id' }); d.createObjectStore('data'); d.createObjectStore('backup'); d.createObjectStore('assets'); };
      r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
    });
    return this.db;
  }
  async list() { const db = await this.open(); return (await req(db.transaction('meta').objectStore('meta').getAll())).sort((a, b) => b.updatedAt - a.updatedAt); }
  async load(id) {
    const db = await this.open(), d = await req(db.transaction('data').objectStore('data').get(id));
    if (!d) throw new Error('プロジェクトが見つかりません: ' + id); return d;
  }
  async getBackup(id) { const db = await this.open(); return (await req(db.transaction('backup').objectStore('backup').get(id))) || null; }
  async save(project, { snapshot = false } = {}) {
    const db = await this.open(); project.updatedAt = Date.now();
    const tx = db.transaction(['meta', 'data', 'backup'], 'readwrite'), id = project.id, data = tx.objectStore('data'), bk = tx.objectStore('backup');
    const g = data.get(id);
    g.onsuccess = () => {
      const old = g.result, gb = bk.get(id);
      gb.onsuccess = () => {
        const b = gb.result;
        if (old && (snapshot || !b || old.updatedAt - b.at >= BACKUP_INTERVAL)) bk.put({ at: old.updatedAt, data: old }, id);
        data.put(copy(project), id);
        tx.objectStore('meta').put({ id, name: project.name, createdAt: project.createdAt, updatedAt: project.updatedAt, scenes: project.scenes.length, assets: project.assets.length });
      };
    };
    await done(tx);
  }
  async delete(id) {
    const db = await this.open(), tx = db.transaction(['meta', 'data', 'backup', 'assets'], 'readwrite');
    tx.objectStore('meta').delete(id); tx.objectStore('data').delete(id); tx.objectStore('backup').delete(id);
    tx.objectStore('assets').delete(IDBKeyRange.bound(id + ':', id + ':\uffff'));
    await done(tx);
  }
  async putAsset(pid, aid, blob) { const db = await this.open(), tx = db.transaction('assets', 'readwrite'); tx.objectStore('assets').put({ blob, name: blob.name || '', type: blob.type || '' }, pid + ':' + aid); await done(tx); }
  async getAsset(pid, aid) { const db = await this.open(), r = await req(db.transaction('assets').objectStore('assets').get(pid + ':' + aid)); return r ? r.blob : null; }
  async deleteAsset(pid, aid) { const db = await this.open(), tx = db.transaction('assets', 'readwrite'); tx.objectStore('assets').delete(pid + ':' + aid); await done(tx); }
  static async estimate() { try { return (navigator.storage && navigator.storage.estimate) ? await navigator.storage.estimate() : null; } catch (_) { return null; } }
  static async persist() { try { return (navigator.storage && navigator.storage.persist) ? await navigator.storage.persist() : false; } catch (_) { return false; } }
}
