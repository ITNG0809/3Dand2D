// エディターのドキュメント: プロジェクト全体を保持し、現在のモード(3D/2D)に対応するシーン/ルームを「アクティブ」として扱う。
import { t } from './engine-i18n.js';
import { composite } from './engine-history.js';
import { createProject, makeScene, insertScene, removeSceneById, newId } from './engine-project.js';

export class ProjectDoc {
  constructor(bus, project = createProject()) { this.bus = bus; this.mode = '3d'; this.project = project; }
  setProject(p) { this.project = p; this.bus.emit('project:changed'); this.bus.emit('doc:changed', { kind: 'load' }); }
  setMode(m) { this.mode = m; this.bus.emit('doc:changed', { kind: 'mode' }); }
  sceneById(id) { return this.project.scenes.find(s => s.id === id); }
  get scene() { return this.sceneById(this.project.active[this.mode]); }
  scenesOfKind(kind) { return this.project.scenes.filter(s => s.kind === kind); }
  setActiveScene(id) { const s = this.sceneById(id); if (!s) return; this.project.active[s.kind] = id; this.bus.emit('doc:changed', { kind: 'scene', id }); }
  get items() { const s = this.scene; return s ? s.objects : []; }
  get(id, sceneId) { const s = sceneId ? this.sceneById(sceneId) : this.scene; return s ? s.objects.find(o => o.id === id) : undefined; }
  ids() { return this.items.map(i => i.id); }
  newId() { return newId(this.project, 'o', 'obj'); }
  newAssetId() { return newId(this.project, 'a', 'asset'); }
  nextName() { return t('obj.name', { n: ++this.project.counters.name }); }
  insert(item, index, sceneId) { const s = sceneId ? this.sceneById(sceneId) : this.scene; s.objects.splice(index === undefined ? s.objects.length : index, 0, item); this.bus.emit('doc:changed', { kind: 'insert', id: item.id }); }
  remove(id, sceneId) { const s = sceneId ? this.sceneById(sceneId) : this.scene, i = s.objects.findIndex(o => o.id === id); if (i < 0) return -1; s.objects.splice(i, 1); this.bus.emit('doc:changed', { kind: 'remove', id }); return i; }
  rename(id, name, sceneId) { const o = this.get(id, sceneId); if (!o) return; o.name = name; this.bus.emit('doc:changed', { kind: 'rename', id }); }
  insertScene(s, index) { insertScene(this.project, s, index); this.bus.emit('doc:changed', { kind: 'scene-add', id: s.id }); }
  removeScene(id) { const i = removeSceneById(this.project, id); this.bus.emit('doc:changed', { kind: 'scene-remove', id }); return i; }
  addAsset(rec) { this.project.assets.push(rec); this.bus.emit('doc:changed', { kind: 'asset-add', id: rec.id }); }
  removeAsset(id) { const i = this.project.assets.findIndex(a => a.id === id); if (i >= 0) this.project.assets.splice(i, 1); this.bus.emit('doc:changed', { kind: 'asset-remove', id }); }
  renameProject(name) { this.project.name = name; this.bus.emit('doc:changed', { kind: 'project-rename' }); }
}

// ---- コマンド(対象シーンを作成時に固定するので、シーンを切り替えた後のUndoでも正しいシーンに作用する) ----
export function cmdAdd(doc, name = doc.nextName()) {
  const sid = doc.scene.id; let item = null, idx;
  return {
    label: t('cmd.add', { name }),
    do() { item = item || { id: doc.newId(), name }; doc.insert(item, idx, sid); },
    undo() { idx = doc.remove(item.id, sid); },
    get itemId() { return item && item.id; },
  };
}
export function cmdRemove(doc, id) {
  const sid = doc.scene.id, it = doc.get(id, sid); let idx = -1;
  return { label: t('cmd.remove', { name: it ? it.name : id }), do() { idx = doc.remove(id, sid); }, undo() { doc.insert(it, idx < 0 ? undefined : idx, sid); } };
}
export function cmdRemoveMany(doc, ids) {
  const cmds = ids.map(i => cmdRemove(doc, i));
  return cmds.length === 1 ? cmds[0] : composite(t('cmd.removeMany', { n: cmds.length }), cmds);
}
export function cmdRename(doc, id, after) {
  const sid = doc.scene.id, before = doc.get(id, sid).name;
  return {
    label: t('cmd.rename', { name: after }), mergeKey: 'rename:' + id, id, after,
    do() { doc.rename(id, this.after, sid); }, undo() { doc.rename(id, before, sid); },
    absorb(next) { if (next.mergeKey !== this.mergeKey) return false; this.after = next.after; this.label = next.label; return true; },
  };
}
export function cmdAddScene(doc, kind) {
  const scene = makeScene(doc.project, kind); let prevActive;
  return {
    label: t('cmd.addScene', { name: scene.name }),
    do() { prevActive = doc.project.active[kind]; doc.insertScene(scene); doc.setActiveScene(scene.id); },
    undo() { doc.removeScene(scene.id); if (doc.sceneById(prevActive)) doc.setActiveScene(prevActive); },
    get sceneId() { return scene.id; },
  };
}
