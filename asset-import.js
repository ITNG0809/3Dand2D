// アセットの分類と取り込み。Blob本体は保存層(IndexedDB)、メタ情報はプロジェクトに記録する。
const EXT = {
  image: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp'], audio: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'],
  model: ['glb', 'gltf'], font: ['ttf', 'otf', 'woff', 'woff2'], data: ['json', 'txt', 'csv'],
};
export function classifyFile(name, mime = '') {
  const ext = (name.split('.').pop() || '').toLowerCase();
  for (const [k, list] of Object.entries(EXT)) if (list.includes(ext)) return k;
  if (mime.startsWith('image/')) return 'image'; if (mime.startsWith('audio/')) return 'audio';
  return 'other';
}
export function formatSize(n) { return n < 1024 ? n + 'B' : n < 1048576 ? (n / 1024).toFixed(1) + 'KB' : n < 1073741824 ? (n / 1048576).toFixed(1) + 'MB' : (n / 1073741824).toFixed(2) + 'GB'; }

// 先にBlobを保存してからメタ情報を追加する(メタだけ残って実体が無い状態を作らない)。1件失敗しても他は続ける。
export async function importAssets(files, { doc, store }) {
  const ok = [], failed = [];
  for (const f of files) {
    const id = doc.newAssetId();
    try {
      await store.putAsset(doc.project.id, id, f);
      doc.addAsset({ id, name: f.name, kind: classifyFile(f.name, f.type), mime: f.type || '', size: f.size, addedAt: Date.now() });
      ok.push(f.name);
    } catch (e) { failed.push({ name: f.name, error: e && e.message ? e.message : String(e) }); }
  }
  return { ok, failed };
}
