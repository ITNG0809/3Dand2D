// node dock-layout.test.mjs — ドッキングのレイアウト操作の検査(ネットワーク・ブラウザ不要)
import assert from 'node:assert/strict';
import { tabs, split, createLayout, movePanel, resize, setActive, listPanels, allGroups, findNode, isValidLayout } from './dock-layout.js';
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };
const base = () => createLayout(split('s1', 'row', [tabs('g1', ['H']), split('s2', 'col', [tabs('g2', ['S']), tabs('g3', ['C'])], [0.7, 0.3]), tabs('g4', ['I'])], [0.2, 0.6, 0.2]));
const ids = ['H', 'S', 'C', 'I'];
const sums = L => { const r = []; const w = x => { if (x.type === 'split') { r.push(x.sizes.reduce((a, b) => a + b, 0)); assert.equal(x.sizes.length, x.children.length); x.children.forEach(w); } }; w(L.root); return r; };
const ok = L => { assert.ok(isValidLayout(L, ids), '全パネルが1回ずつ'); for (const s of sums(L)) assert.ok(Math.abs(s - 1) < 1e-9, '割合の合計=1'); };

t('初期レイアウトは妥当', () => ok(base()));
t('center: タブに統合し、空グループと不要な分割が消える', () => {
  const L = movePanel(base(), 'C', 'g2', 'center'); ok(L);
  assert.equal(allGroups(L).length, 3);
  assert.deepEqual(findNode(L, 'g2').panels, ['S', 'C']); assert.equal(findNode(L, 'g2').active, 'C');
  assert.equal(L.root.children.length, 3); // s2 が消えて row の3列になる
});
t('edge: 同方向の分割は兄弟として挿入(入れ子にしない)', () => {
  const L = movePanel(base(), 'H', 'g4', 'left'); ok(L);
  assert.equal(L.root.type, 'split'); assert.equal(L.root.children.length, 3); // g1が消え、g4の左に新グループ
});
t('edge: 異方向の分割は新しい分割で包む', () => {
  const L = movePanel(base(), 'I', 'g1', 'bottom'); ok(L);
  const g = allGroups(L).find(x => x.panels.includes('I')); assert.ok(g);
  const parent = L.root.children.find(c => c.type === 'split' && c.children.some(k => k.id === 'g1'));
  assert.equal(parent.dir, 'col');
});
t('自分だけのグループを自分の隣へ移動しても変化なし', () => {
  const b = base(); assert.deepEqual(movePanel(b, 'H', 'g1', 'right'), b);
});
t('2枚タブのグループから分割して取り出せる', () => {
  let L = movePanel(base(), 'C', 'g2', 'center');
  L = movePanel(L, 'C', 'g2', 'right'); ok(L);
  assert.equal(allGroups(L).length, 4); assert.deepEqual(findNode(L, 'g2').panels, ['S']);
});
t('連続操作しても全パネルが保たれる', () => {
  let L = base();
  const ops = [['H', 'g2', 'center'], ['I', 'g3', 'top'], ['C', 'g2', 'left'], ['S', 'g3', 'bottom'], ['H', 'g3', 'right'], ['I', 'g2', 'center']];
  for (const [p, g, z] of ops) { const groups = allGroups(L).map(x => x.id); const target = groups.includes(g) ? g : groups[0]; L = movePanel(L, p, target, z); ok(L); }
});
t('resize: 最小サイズを下回らない', () => {
  const L = resize(base(), 's1', 0, 5); ok(L);
  assert.ok(L.root.sizes[1] >= 0.06 - 1e-9 && L.root.sizes[0] > 0.2);
  const M = resize(base(), 's1', 0, -5); assert.ok(M.root.sizes[0] >= 0.06 - 1e-9); ok(M);
});
t('setActive / JSON往復 / 破損データの検出', () => {
  const L = setActive(movePanel(base(), 'C', 'g2', 'center'), 'S'); assert.equal(findNode(L, 'g2').active, 'S');
  const R = JSON.parse(JSON.stringify(L)); assert.deepEqual(R, L); ok(R);
  const bad = JSON.parse(JSON.stringify(L)); findNode(bad, 'g2').panels.push('H');
  assert.equal(isValidLayout(bad, ids), false); assert.equal(isValidLayout(null, ids), false);
});
t('存在しないパネル/グループはエラー', () => {
  assert.throws(() => movePanel(base(), 'X', 'g1', 'center')); assert.throws(() => movePanel(base(), 'H', 'zz', 'center'));
});
console.log(n + ' dock tests passed');
