// node project-data.test.mjs — プロジェクト形式・移行・ZIP・アセット分類の検査(ブラウザ不要)
import assert from 'node:assert/strict';
import { createProject, migrateProject, makeScene, insertScene, removeSceneById, newId, FORMAT } from './engine-project.js';
import { projectToFiles, filesToProject, assetFileName } from './project-zip.js';
import { classifyFile, formatSize, importAssets } from './asset-import.js';
import { ProjectDoc } from './editor-doc.js';
import { EventBus } from './engine-events.js';
let n = 0; const t = (name, fn) => Promise.resolve(fn()).then(() => { n++; console.log('ok -', name); });

await t('新規プロジェクトは3D/2Dのシーンを1つずつ持つ', () => {
  const p = createProject('テスト'); assert.equal(p.format, FORMAT); assert.equal(p.scenes.length, 2);
  assert.deepEqual(p.scenes.map(s => s.kind).sort(), ['2d', '3d']); assert.ok(p.active['3d'] && p.active['2d']);
});
await t('JSON往復+migrateで内容が変わらない', () => { const p = createProject(); p.scenes[0].objects.push({ id: 'o1', name: 'あ' }); p.counters.obj = 1; assert.deepEqual(migrateProject(JSON.parse(JSON.stringify(p))), p); });
await t('壊れたデータの修復: カウンタ・active・種類ごとの最低1シーン', () => {
  const p = migrateProject({ format: 1, id: 'x', name: '', scenes: [{ id: 's7', kind: '3d', name: 'S', objects: [{ id: 'o9', name: 'a' }] }], counters: { obj: 2 }, active: { '3d': 'ghost' } });
  assert.equal(p.name, '無題'); assert.ok(p.counters.obj >= 9 && p.counters.scene >= 7); assert.equal(p.active['3d'], 's7');
  assert.ok(p.scenes.some(s => s.kind === '2d')); assert.ok(p.scenes.find(s => s.id === p.active['2d']));
  const id = newId(p, 'o', 'obj'); assert.ok(!p.scenes.some(s => s.objects.some(o => o.id === id)), 'IDが衝突しない');
});
await t('不正・未来形式・欠落はエラー', () => {
  for (const bad of [null, [], 'x', {}, { format: 1 }, { format: 1, id: 'a', scenes: 'x' }, { format: 1, id: 'a', scenes: [{ id: 's1', kind: 'xx' }] }]) assert.throws(() => migrateProject(bad), Error);
  assert.throws(() => migrateProject({ format: FORMAT + 1, id: 'a', scenes: [] }), /新しい形式/);
});
await t('最後のシーンは削除できない', () => { const p = createProject(); assert.throws(() => removeSceneById(p, p.active['3d']), /最後/); const s = makeScene(p, '3d'); insertScene(p, s); assert.equal(removeSceneById(p, s.id), 2); });
await t('アセット分類・サイズ表記', () => {
  assert.equal(classifyFile('a.PNG'), 'image'); assert.equal(classifyFile('x.glb'), 'model'); assert.equal(classifyFile('b.mp3'), 'audio'); assert.equal(classifyFile('f.woff2'), 'font');
  assert.equal(classifyFile('noext', 'image/webp'), 'image'); assert.equal(classifyFile('a.bin'), 'other'); assert.equal(formatSize(1536), '1.5KB'); assert.equal(formatSize(5 * 1048576), '5.0MB');
});
await t('アセット取り込み: 実体を先に保存、失敗した1件だけ除外', async () => {
  const doc = new ProjectDoc(new EventBus()), stored = new Map();
  const store = { async putAsset(pid, id, f) { if (f.name === 'bad.png') throw new Error('容量不足'); stored.set(pid + ':' + id, f); } };
  const mk = (name, type = '') => new Blob(['xyz'], { type }); const f1 = Object.assign(mk('a.png', 'image/png'), { name: 'a.png' }), f2 = Object.assign(mk('bad.png'), { name: 'bad.png' }), f3 = Object.assign(mk('s.json'), { name: 's.json' });
  const r = await importAssets([f1, f2, f3], { doc, store });
  assert.deepEqual(r.ok, ['a.png', 's.json']); assert.equal(r.failed.length, 1); assert.match(r.failed[0].error, /容量/);
  assert.deepEqual(doc.project.assets.map(a => a.kind), ['image', 'data']); assert.equal(stored.size, 2);
  assert.equal(new Set(doc.project.assets.map(a => a.id)).size, 2);
});
await t('ZIP往復: project.json+アセット(フラット名)、欠落アセットを報告', async () => {
  const p = createProject('ZIP'); p.assets.push({ id: 'a1', name: 'x/y:z.png', kind: 'image', mime: 'image/png', size: 3 }, { id: 'a2', name: 'gone.mp3', kind: 'audio', mime: '', size: 1 }); p.counters.asset = 2;
  const { files, missing } = await projectToFiles(p, async id => (id === 'a1' ? new Blob([new Uint8Array([1, 2, 3])]) : null));
  assert.deepEqual(missing, ['gone.mp3']); assert.ok(files['project.json']); const fn = assetFileName(p.assets[0]); assert.ok(!/[\/:]/.test(fn)); assert.ok(files[fn]);
  assert.ok(Object.keys(files).every(k => !k.includes('/')), 'フォルダを含まない');
  const r = filesToProject(files); assert.equal(r.project.name, 'ZIP'); assert.deepEqual([...r.assetData.get('a1')], [1, 2, 3]); assert.deepEqual(r.missing, ['gone.mp3']);
  assert.throws(() => filesToProject({}), /project\.json/); assert.throws(() => filesToProject({ 'project.json': new TextEncoder().encode('{') }), /読み取れません/);
});
console.log(n + ' project-data tests passed');
