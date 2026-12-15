// ドッキングレイアウトの純粋ロジック(DOM非依存・Nodeでテスト可能)。すべての操作は新しいレイアウトを返す。
// ノード: {type:'split', id, dir:'row'|'col', children:[...], sizes:[割合...]} / {type:'tabs', id, panels:[パネルID...], active}
const MIN = 0.06;
const clone = l => JSON.parse(JSON.stringify(l));
export const tabs = (id, panels, active) => ({ type: 'tabs', id, panels: [...panels], active: active === undefined ? panels[0] : active });
export const split = (id, dir, children, sizes) => ({ type: 'split', id, dir, children, sizes: sizes || children.map(() => 1 / children.length) });
export const createLayout = (root, nextId = 1000) => ({ root, nextId });

function walk(n, fn, parent = null) { fn(n, parent); if (n.type === 'split') n.children.forEach(c => walk(c, fn, n)); }
export function findNode(L, id) { let r = null; if (L.root) walk(L.root, n => { if (n.id === id) r = n; }); return r; }
export function findParent(L, id) { let r = null; if (L.root) walk(L.root, (n, p) => { if (n.id === id) r = p; }); return r; }
export function allGroups(L) { const r = []; if (L.root) walk(L.root, n => { if (n.type === 'tabs') r.push(n); }); return r; }
export function findGroup(L, panelId) { return allGroups(L).find(g => g.panels.includes(panelId)) || null; }
export function listPanels(L) { return allGroups(L).flatMap(g => g.panels); }

// 保存データの検証: 全パネルがちょうど1回ずつ存在すること(壊れた保存データでUIが空にならないように)
export function isValidLayout(L, panelIds) {
  try {
    if (!L || !L.root) return false;
    const ps = listPanels(L).slice().sort(), want = panelIds.slice().sort();
    return ps.length === want.length && ps.every((p, i) => p === want[i]);
  } catch (_) { return false; }
}

function replaceNode(L, id, nn) {
  const p = findParent(L, id);
  if (!p) L.root = nn; else p.children[p.children.findIndex(c => c.id === id)] = nn;
}
function normalize(a) { const s = a.reduce((x, y) => x + y, 0) || 1; for (let i = 0; i < a.length; i++) a[i] /= s; }
function tidy(L) { // 同方向の入れ子分割を平坦化し、割合を正規化する
  const f = n => {
    if (n.type !== 'split') return;
    n.children.forEach(f);
    for (let i = 0; i < n.children.length;) {
      const c = n.children[i];
      if (c.type === 'split' && c.dir === n.dir) { const w = n.sizes[i]; n.children.splice(i, 1, ...c.children); n.sizes.splice(i, 1, ...c.sizes.map(x => x * w)); } else i++;
    }
    normalize(n.sizes);
  };
  if (L.root) f(L.root);
}
function removeNode(L, id) {
  const p = findParent(L, id);
  if (!p) { L.root = null; return; }
  const i = p.children.findIndex(c => c.id === id);
  p.children.splice(i, 1); p.sizes.splice(i, 1); normalize(p.sizes);
  if (p.children.length === 1) replaceNode(L, p.id, p.children[0]);
}
function detach(L, panelId) {
  const g = findGroup(L, panelId);
  if (!g) throw new Error('パネルが存在しません: ' + panelId);
  g.panels = g.panels.filter(p => p !== panelId);
  if (g.active === panelId) g.active = g.panels[0] === undefined ? null : g.panels[0];
  if (!g.panels.length) removeNode(L, g.id);
}

// zone: 'center'(タブに統合) / 'left' 'right' 'top' 'bottom'(対象グループの隣に分割して配置)
export function movePanel(layout, panelId, targetId, zone) {
  const L = clone(layout);
  const src = findGroup(L, panelId);
  if (!src) throw new Error('パネルが存在しません: ' + panelId);
  const t0 = findNode(L, targetId);
  if (!t0 || t0.type !== 'tabs') throw new Error('移動先グループが存在しません: ' + targetId);
  if (zone === 'center') {
    if (src.id === targetId) return L;
    detach(L, panelId);
    const t = findNode(L, targetId); t.panels.push(panelId); t.active = panelId;
    tidy(L); return L;
  }
  if (src.id === targetId && src.panels.length === 1) return L; // 自分だけのグループを自分の隣へ: 変化なし
  detach(L, panelId);
  const t = findNode(L, targetId);
  const g = tabs('g' + L.nextId++, [panelId], panelId);
  const dir = zone === 'left' || zone === 'right' ? 'row' : 'col';
  const before = zone === 'left' || zone === 'top';
  const p = findParent(L, targetId);
  if (p && p.dir === dir) {
    const i = p.children.findIndex(c => c.id === targetId), half = p.sizes[i] / 2;
    p.sizes[i] = half;
    p.children.splice(before ? i : i + 1, 0, g); p.sizes.splice(before ? i : i + 1, 0, half);
  } else {
    replaceNode(L, targetId, split('s' + L.nextId++, dir, before ? [g, t] : [t, g], [0.5, 0.5]));
  }
  tidy(L); return L;
}
export function setActive(layout, panelId) {
  const L = clone(layout); const g = findGroup(L, panelId);
  if (g) g.active = panelId; return L;
}
// 境界線 i (子 i と i+1 の間) を割合 d だけ動かす。最小サイズを下回らないよう制限する。
export function resize(layout, splitId, i, d) {
  const L = clone(layout); const s = findNode(L, splitId);
  d = Math.max(-(s.sizes[i] - MIN), Math.min(s.sizes[i + 1] - MIN, d));
  s.sizes[i] += d; s.sizes[i + 1] -= d; return L;
}
