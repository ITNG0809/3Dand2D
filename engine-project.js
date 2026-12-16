// プロジェクトデータ形式(純粋ロジック)。形式を変えるときは FORMAT を上げ、MIGRATIONS に旧→新の変換関数を追加する。
export const FORMAT = 1;
const KIND_NAME = { '3d': 'シーン', '2d': 'ルーム' };
export const SCENE_KINDS = Object.keys(KIND_NAME);
const clone = x => JSON.parse(JSON.stringify(x));
const rid = () => Math.random().toString(36).slice(2, 8);

export function createProject(name = '新しいプロジェクト', now = Date.now()) {
  const p = {
    format: FORMAT, id: 'p' + now.toString(36) + rid(), name, createdAt: now, updatedAt: now,
    counters: { obj: 0, scene: 0, asset: 0, name: 0 }, scenes: [], assets: [], active: { '3d': null, '2d': null }, settings: {},
  };
  for (const k of SCENE_KINDS) insertScene(p, makeScene(p, k));
  return p;
}
export function makeScene(p, kind) {
  const n = ++p.counters.scene, count = p.scenes.filter(s => s.kind === kind).length + 1;
  return { id: 's' + n, kind, name: KIND_NAME[kind] + ' ' + count, objects: [] };
}
export function insertScene(p, s, index = p.scenes.length) { p.scenes.splice(index, 0, s); if (!p.active[s.kind]) p.active[s.kind] = s.id; }
export function removeSceneById(p, id) {
  const i = p.scenes.findIndex(s => s.id === id); if (i < 0) return -1;
  const s = p.scenes[i];
  if (p.scenes.filter(x => x.kind === s.kind).length <= 1) throw new Error('最後の' + KIND_NAME[s.kind] + 'は削除できません');
  p.scenes.splice(i, 1);
  if (p.active[s.kind] === id) p.active[s.kind] = p.scenes.find(x => x.kind === s.kind).id;
  return i;
}
export const newId = (p, prefix, counter) => prefix + (++p.counters[counter]);

const MIGRATIONS = {}; // 例: MIGRATIONS[1] = d => { ...変換...; d.format = 2; return d; }

export function migrateProject(data) {
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('プロジェクトデータが不正です');
  let d = clone(data);
  if (typeof d.format !== 'number') throw new Error('プロジェクトの形式バージョンがありません');
  if (d.format > FORMAT) throw new Error('このプロジェクトは新しい形式(v' + d.format + ')です。エディターを更新してください');
  while (d.format < FORMAT) { const m = MIGRATIONS[d.format]; if (!m) throw new Error('v' + d.format + ' からの移行手順がありません'); d = m(d); }
  return repair(d);
}
const maxNum = (ids, pre) => ids.reduce((m, id) => { const r = new RegExp('^' + pre + '(\\d+)$').exec(id); return r ? Math.max(m, +r[1]) : m; }, 0);
function repair(d) {
  if (typeof d.id !== 'string' || !d.id) throw new Error('プロジェクトIDがありません');
  d.name = typeof d.name === 'string' && d.name ? d.name : '無題';
  if (!Array.isArray(d.scenes)) throw new Error('scenes がありません');
  if (!Array.isArray(d.assets)) d.assets = [];
  d.settings = d.settings && typeof d.settings === 'object' ? d.settings : {};
  d.createdAt = +d.createdAt || Date.now(); d.updatedAt = +d.updatedAt || d.createdAt;
  for (const s of d.scenes) {
    if (!s || typeof s.id !== 'string' || !KIND_NAME[s.kind]) throw new Error('シーンのデータが不正です');
    s.name = s.name || s.id; if (!Array.isArray(s.objects)) s.objects = [];
    for (const o of s.objects) if (!o || typeof o.id !== 'string') throw new Error('オブジェクトのデータが不正です');
  }
  for (const a of d.assets) if (!a || typeof a.id !== 'string') throw new Error('アセットのデータが不正です');
  const c = d.counters && typeof d.counters === 'object' ? d.counters : {};
  d.counters = {
    obj: Math.max(+c.obj || 0, maxNum(d.scenes.flatMap(s => s.objects.map(o => o.id)), 'o')),
    scene: Math.max(+c.scene || 0, maxNum(d.scenes.map(s => s.id), 's')),
    asset: Math.max(+c.asset || 0, maxNum(d.assets.map(a => a.id), 'a')),
    name: +c.name || 0,
  };
  d.active = d.active && typeof d.active === 'object' ? d.active : {};
  for (const k of SCENE_KINDS) {
    if (!d.scenes.some(s => s.kind === k)) d.scenes.push(makeScene(d, k)); // 種類ごとに最低1つ
    if (!d.scenes.some(s => s.id === d.active[k] && s.kind === k)) d.active[k] = d.scenes.find(s => s.kind === k).id;
  }
  return d;
}
