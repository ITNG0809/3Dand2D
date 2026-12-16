// node editor-core.test.mjs — P1共通基盤のロジック検査(ブラウザ不要)
import assert from 'node:assert/strict';
import { EventBus } from './engine-events.js';
import { CommandManager, composite } from './engine-history.js';
import { Selection } from './engine-selection.js';
import { t, ja } from './engine-i18n.js';
import { ActionRegistry, parseShortcut, matchShortcut, formatShortcut } from './engine-actions.js';
import { ProjectDoc, cmdAdd, cmdRemoveMany, cmdRename, cmdAddScene } from './editor-doc.js';
import { defaultLayout } from './editor-shell.js';
import { isValidLayout } from './dock-layout.js';
let n = 0; const tt = (name, fn) => { fn(); n++; console.log('ok -', name); };
const setup = () => { const bus = new EventBus(); const doc = new ProjectDoc(bus); let clock = 1000; const hist = new CommandManager({ now: () => clock }); return { bus, doc, hist, tick: ms => { clock += ms; } }; };

tt('EventBus: on/once/off と例外の分離', () => {
  const b = new EventBus(), got = [], errs = [];
  b.onError = (e, evt) => errs.push(evt);
  const off = b.on('x', v => got.push('a' + v)); b.on('x', () => { throw new Error('boom'); }); b.on('x', v => got.push('c' + v));
  b.once('x', v => got.push('once' + v));
  assert.equal(b.emit('x', 1), 3); assert.deepEqual(got, ['a1', 'c1', 'once1']); assert.deepEqual(errs, ['x']);
  off(); b.emit('x', 2); assert.deepEqual(got, ['a1', 'c1', 'once1', 'c2']);
});
tt('History: 追加→Undo→Redo、新規操作でRedoが消える', () => {
  const { doc, hist } = setup();
  const c = cmdAdd(doc); hist.execute(c); assert.equal(doc.items.length, 1); assert.equal(hist.undoLabel, c.label);
  assert.ok(hist.undo()); assert.equal(doc.items.length, 0); assert.ok(hist.canRedo);
  assert.ok(hist.redo()); assert.equal(doc.items.length, 1); assert.equal(doc.items[0].id, c.itemId);
  hist.undo(); hist.execute(cmdAdd(doc)); assert.equal(hist.canRedo, false);
  assert.equal(hist.undo() && hist.undo(), false); // 履歴が尽きたら false
});
tt('History: 削除のUndoで元の位置に戻る(複数削除も)', () => {
  const { doc, hist } = setup();
  for (let i = 0; i < 4; i++) hist.execute(cmdAdd(doc));
  const [a, b, c, d] = doc.ids();
  hist.execute(cmdRemoveMany(doc, [b, c])); assert.deepEqual(doc.ids(), [a, d]);
  hist.undo(); assert.deepEqual(doc.ids(), [a, b, c, d]);
  hist.redo(); assert.deepEqual(doc.ids(), [a, d]);
});
tt('History: 連続リネームは時間窓内なら1操作にまとまる', () => {
  const { doc, hist, tick } = setup();
  const add = cmdAdd(doc, '元'); hist.execute(add); const id = add.itemId;
  hist.execute(cmdRename(doc, id, 'あ')); tick(100); hist.execute(cmdRename(doc, id, 'あい')); tick(100); hist.execute(cmdRename(doc, id, 'あいう'));
  assert.equal(doc.get(id).name, 'あいう'); assert.equal(hist.u.length, 2);
  hist.undo(); assert.equal(doc.get(id).name, '元'); hist.redo(); assert.equal(doc.get(id).name, 'あいう');
  tick(2000); hist.execute(cmdRename(doc, id, 'べつ')); assert.equal(hist.u.length, 3); // 窓を過ぎたら別操作
});
tt('History: Undo直後の入力は過去の操作に混ざらない / 上限 / composite', () => {
  const { doc, hist, tick } = setup();
  const add = cmdAdd(doc, 'x'); hist.execute(add); const id = add.itemId;
  hist.execute(cmdRename(doc, id, 'a')); hist.undo(); hist.execute(cmdRename(doc, id, 'b'));
  assert.equal(hist.u.length, 2);
  const small = new CommandManager({ limit: 2 }); const d2 = new ProjectDoc(new EventBus());
  for (let i = 0; i < 5; i++) small.execute(cmdAdd(d2)); assert.equal(small.u.length, 2);
  const log = []; const comp = composite('c', [{ do: () => log.push('d1'), undo: () => log.push('u1') }, { do: () => log.push('d2'), undo: () => log.push('u2') }]);
  comp.do(); comp.undo(); assert.deepEqual(log, ['d1', 'd2', 'u2', 'u1']);
});
tt('Selection: 変更通知・重複排除・prune', () => {
  const b = new EventBus(), s = new Selection(b), ev = []; b.on('selection:changed', ids => ev.push(ids));
  s.set(['a', 'a', 'b']); assert.deepEqual(s.ids, ['a', 'b']); s.set(['a', 'b']); assert.equal(ev.length, 1);
  s.toggle('b'); assert.deepEqual(s.ids, ['a']); s.add('c'); s.prune(['c']); assert.deepEqual(s.ids, ['c']); s.clear(); assert.equal(s.count, 0);
});
tt('ドキュメント変更でSelectionをpruneできる(削除Undo連携)', () => {
  const { bus, doc, hist } = setup(), sel = new Selection(bus);
  bus.on('doc:changed', () => sel.prune(doc.ids()));
  const c = cmdAdd(doc); hist.execute(c); sel.set([c.itemId]); hist.undo(); assert.equal(sel.count, 0);
});
tt('i18n: 置換とキー欠落時の挙動', () => {
  assert.equal(t('cmd.add', { name: 'X' }), '「X」を追加'); assert.equal(t('no.such.key'), 'no.such.key'); assert.equal(t('status.selected', {}), '選択: {n}');
});
tt('Actions: ショートカット判定・無効時は実行しない・入力中は無視', () => {
  const reg = new ActionRegistry(); let ran = 0, on = true;
  reg.register({ id: 'u', label: 'U', shortcuts: ['Mod+Z'], enabled: () => on, run: () => ran++ });
  reg.register({ id: 'r', label: 'R', shortcuts: ['Mod+Shift+Z', 'Mod+Y'], run: () => ran += 10 });
  const ev = (o) => ({ key: 'z', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, target: { tagName: 'DIV' }, preventDefault() {}, ...o });
  assert.ok(reg.handleKey(ev({ ctrlKey: true }))); assert.equal(ran, 1);
  assert.ok(reg.handleKey(ev({ metaKey: true, shiftKey: true, key: 'Z' }))); assert.equal(ran, 11);
  assert.ok(reg.handleKey(ev({ ctrlKey: true, key: 'y' }))); assert.equal(ran, 21);
  on = false; assert.equal(reg.handleKey(ev({ ctrlKey: true })), false);
  on = true; assert.equal(reg.handleKey(ev({ ctrlKey: true, target: { tagName: 'INPUT' } })), false);
  assert.equal(reg.handleKey(ev({ key: 'z' })), false);
  assert.throws(() => reg.get('nope')); assert.equal(formatShortcut('Mod+Shift+Z', false), 'Ctrl+Shift+Z'); assert.equal(formatShortcut('Mod+Z', true), '⌘Z');
  assert.deepEqual(parseShortcut('Mod+Shift+Z'), { mod: true, shift: true, alt: false, key: 'z' });
});
tt('レイアウト: 各モード・狭い画面とも全パネルがちょうど1回ずつ', () => {
  const ids = ['console', 'game', 'inspector', 'outliner', 'project', 'view'];
  for (const m of ['3d', '2d']) for (const narrow of [false, true]) assert.ok(isValidLayout(defaultLayout(m, narrow), ids), m + narrow);
});
tt('シーン対応: 別シーンへ切り替えた後のUndoでも作成元のシーンに作用する', () => {
  const { doc, hist } = setup();
  const add = cmdAdd(doc, 'A'); hist.execute(add); const first = doc.scene.id;
  hist.execute(cmdAddScene(doc, '3d')); assert.notEqual(doc.scene.id, first); assert.equal(doc.items.length, 0);
  hist.undo(); assert.equal(doc.scene.id, first); assert.equal(doc.items.length, 1); // シーン追加のUndoで元のシーンに戻る
  hist.execute(cmdAddScene(doc, '3d')); doc.setActiveScene(first); hist.undo(); assert.equal(doc.scenesOfKind('3d').length, 1);
  doc.setActiveScene(first); hist.undo(); assert.equal(doc.items.length, 0); // Aの追加を取り消し
});
tt('モード別アクティブシーン: 3Dと2Dで独立', () => {
  const { doc } = setup(); const s3 = doc.scene.id; doc.setMode('2d'); assert.equal(doc.scene.kind, '2d'); assert.notEqual(doc.scene.id, s3);
  doc.insert({ id: doc.newId(), name: 'r' }); doc.setMode('3d'); assert.equal(doc.items.length, 0); doc.setMode('2d'); assert.equal(doc.items.length, 1);
});
console.log(n + ' editor-core tests passed');
