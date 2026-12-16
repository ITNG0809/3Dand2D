// エディターシェル: メニュー・ツールバー・2D/3Dモード切替・ドッキング・保存・アセット・ゲーム再生・ショートカット。
import { EventBus } from './engine-events.js';
import { CommandManager } from './engine-history.js';
import { Selection } from './engine-selection.js';
import { ActionRegistry, formatShortcut } from './engine-actions.js';
import { t } from './engine-i18n.js';
import { Con } from './engine-console.js';
import * as S from './safe-storage.js';
import { createDock } from './dock-ui.js';
import { createLayout, split, tabs, isValidLayout } from './dock-layout.js';
import { ProjectDoc, cmdAdd, cmdRemoveMany, cmdAddScene } from './editor-doc.js';
import { createProject, migrateProject } from './engine-project.js';
import { ProjectStore } from './project-store.js';
import { importAssets, formatSize } from './asset-import.js';
import { projectToFiles, filesToProject } from './project-zip.js';
import { loadLib } from './lib-loader.js';
import { Player } from './editor-player.js';
import { modal, promptDialog, confirmDialog, projectListDialog } from './editor-dialogs.js';
import { buildPanels } from './editor-panels.js';

const MODES = ['3d', '2d'];
const TOOLS = { '3d': ['move', 'rotate', 'scale'], '2d': ['select', 'place', 'erase'] };
const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const fmtDate = ms => new Date(ms).toLocaleString('ja-JP');

export function defaultLayout(mode, narrow = false) {
  if (narrow) return createLayout(split('s1', 'col', [tabs('g1', ['view', 'game']), tabs('g2', ['outliner', 'project', 'inspector', 'console'], 'outliner')], [0.55, 0.45]));
  if (mode === '3d') return createLayout(split('s1', 'row', [tabs('g1', ['outliner', 'project']), split('s2', 'col', [tabs('g2', ['view', 'game']), tabs('g3', ['console'])], [0.72, 0.28]), tabs('g4', ['inspector'])], [0.22, 0.56, 0.22]));
  return createLayout(split('s1', 'row', [tabs('g1', ['outliner']), split('s2', 'col', [tabs('g2', ['view', 'game']), tabs('g3', ['console', 'project'])], [0.7, 0.3]), tabs('g4', ['inspector'])], [0.2, 0.58, 0.22]));
}
function download(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
function pickFiles(accept, multiple) {
  return new Promise(res => { const i = document.createElement('input'); i.type = 'file'; if (accept) i.accept = accept; i.multiple = !!multiple; i.style.display = 'none'; document.body.append(i); i.addEventListener('change', () => { res([...i.files]); i.remove(); }); i.click(); });
}

export async function startEditor(root) {
  const bus = new EventBus();
  bus.onError = (e, evt) => Con.error('イベント「' + evt + '」の処理でエラー: ' + e.message);
  const history = new CommandManager({
    onChange: (kind, cmd, info) => {
      if (cmd && !(info && info.merged)) Con.info((kind === 'undo' ? t('log.undo') : kind === 'redo' ? t('log.redo') : t('log.exec')) + ': ' + cmd.label);
      bus.emit('history:changed');
    },
  });
  const selection = new Selection(bus), doc = new ProjectDoc(bus), actions = new ActionRegistry(), store = new ProjectStore();
  const ctx = { bus, history, selection, doc, actions, store, mode: '3d', playing: false, paused: false, stats: null, tools: { '3d': 'move', '2d': 'select' }, formatSize, estimate: () => ProjectStore.estimate() };
  ctx.player = new Player(ctx);
  bus.on('doc:changed', () => selection.prune(doc.ids()));

  // ---- 保存(自動保存+手動保存)。保存層が使えなくても編集は続けられる ----
  let storeOk = true, dirty = false, saveState = 'saved', saveTimer = null, saving = Promise.resolve(), persistAsked = false;
  const setSave = s => { saveState = s; drawTitle(); };
  function markDirty() { dirty = true; if (!storeOk) { setSave('none'); return; } setSave('dirty'); clearTimeout(saveTimer); saveTimer = setTimeout(() => save(), 1200); }
  async function save({ snapshot = false } = {}) {
    if (!storeOk) return false;
    clearTimeout(saveTimer);
    saving = saving.then(async () => {
      if (!dirty && !snapshot) return;
      dirty = false; setSave('saving');
      try {
        await store.save(doc.project, { snapshot });
        S.put('last-project', doc.project.id, { force: true }).catch(() => {});
        setSave(dirty ? 'dirty' : 'saved');
        if (!persistAsked) { persistAsked = true; ProjectStore.persist().then(ok => { if (ok) Con.info(t('log.persist')); }); }
      } catch (e) {
        dirty = true; setSave('error');
        Con.error('保存に失敗しました: ' + e.message, { guide: ['ブラウザの保存容量が足りない可能性があります。不要なアセットを削除するか、「ZIPで書き出し」でバックアップを取ってください。', '編集内容はこの画面にまだ残っています。'] });
      }
    });
    await saving; return !dirty;
  }
  bus.on('doc:changed', info => { if (info && (info.kind === 'load' || info.kind === 'mode')) return; markDirty(); });

  function switchTo(p) {
    if (ctx.player.running) ctx.player.stop();
    history.clear(); selection.clear(); doc.setProject(p); dirty = false; setSave(storeOk ? 'saved' : 'none');
    if (storeOk) S.put('last-project', p.id, { force: true }).catch(() => {});
  }
  async function newProject(name) {
    await save(); const p = createProject(name || '新しいプロジェクト');
    if (storeOk) { try { await store.save(p); } catch (e) { Con.error('新規プロジェクトを保存できません: ' + e.message); return; } }
    switchTo(p); Con.info(t('log.projectNew', { name: p.name }));
  }
  async function openProject(id) {
    await save(); let p;
    try { p = migrateProject(await store.load(id)); } catch (e) { Con.error('プロジェクトを開けません: ' + e.message, { guide: ['データが壊れている場合は「1つ前の保存状態に戻す」か、ZIPのバックアップから読み込んでください。'] }); return; }
    switchTo(p); Con.info(t('log.projectOpened', { name: p.name }));
  }
  async function deleteProject(p) {
    if (!(await confirmDialog(t('dlg.confirmDelete', { name: p.name })))) return false;
    try { await store.delete(p.id); } catch (e) { Con.error('削除に失敗しました: ' + e.message); return false; }
    if (p.id === doc.project.id) { dirty = false; await newProject(); }
    return true;
  }
  async function importFiles(files) {
    if (!storeOk) { Con.error('保存層が使えないためアセットを取り込めません'); return; }
    const r = await importAssets(files, { doc, store });
    if (r.ok.length) Con.info(t('log.assetsImported', { n: r.ok.length }));
    for (const f of r.failed) Con.error('「' + f.name + '」を取り込めません: ' + f.error, { guide: ['保存容量が足りない可能性があります。不要なアセットを削除してください。'] });
  }
  ctx.importFiles = importFiles;
  ctx.deleteAsset = async id => {
    const a = doc.project.assets.find(x => x.id === id); if (!a || !(await confirmDialog(t('dlg.confirmDeleteAsset', { name: a.name })))) return;
    try { await store.deleteAsset(doc.project.id, id); } catch (e) { Con.error('アセットを削除できません: ' + e.message); return; }
    doc.removeAsset(id);
  };
  async function exportZip() {
    await save(); let fz; try { fz = await loadLib('fflate'); } catch (_) { return; }
    const { files, missing } = await projectToFiles(doc.project, id => store.getAsset(doc.project.id, id));
    if (missing.length) Con.warn('実体が見つからないアセットを除いて書き出します: ' + missing.join(', '));
    const zip = fz.zipSync(files, { level: 1 });
    download(new Blob([zip], { type: 'application/zip' }), doc.project.name.replace(/[\\/:*?"<>|]/g, '_') + '.zip');
    Con.info(t('log.exported', { n: Object.keys(files).length }));
  }
  async function importZip() {
    const [f] = await pickFiles('.zip,application/zip', false); if (!f) return;
    let fz; try { fz = await loadLib('fflate'); } catch (_) { return; }
    let r; try { r = filesToProject(fz.unzipSync(new Uint8Array(await f.arrayBuffer()))); } catch (e) { Con.error('ZIPを読み込めません: ' + e.message); return; }
    r.project.id = createProject().id; // 既存プロジェクトを上書きしないよう新しいIDで取り込む
    if (r.missing.length) Con.warn('ZIP内に実体が無いアセット: ' + r.missing.join(', '));
    try {
      for (const a of r.project.assets) if (r.assetData.has(a.id)) await store.putAsset(r.project.id, a.id, new Blob([r.assetData.get(a.id)], { type: a.mime || '' }));
      await store.save(r.project);
    } catch (e) { Con.error('取り込みに失敗しました: ' + e.message); return; }
    await save(); switchTo(r.project); Con.info(t('log.imported', { name: r.project.name }));
  }
  async function restoreBackup() {
    let b; try { b = await store.getBackup(doc.project.id); } catch (e) { Con.error('バックアップを読めません: ' + e.message); return; }
    if (!b) { Con.warn(t('log.noBackup')); return; }
    if (!(await confirmDialog(t('dlg.confirmRestore', { date: fmtDate(b.at) })))) return;
    let p; try { p = migrateProject(b.data); } catch (e) { Con.error('バックアップが壊れています: ' + e.message); return; }
    await save(); switchTo(p); markDirty(); await save({ snapshot: true }); Con.info(t('log.restored'));
  }

  // ---- アクション登録 ----
  const A = d => actions.register({ ...d, label: t('act.' + d.id) });
  A({ id: 'file.new', run: async () => { const n = await promptDialog(t('dlg.newProject'), t('dlg.name'), '新しいプロジェクト'); if (n) newProject(n); } });
  A({ id: 'file.open', run: () => projectListDialog({ list: () => store.list(), currentId: doc.project.id, onOpen: openProject, onDelete: deleteProject, fmtDate }) });
  A({ id: 'file.save', shortcuts: ['Mod+S'], run: async () => { dirty = true; if (await save({ snapshot: true })) Con.info(t('log.saved')); } });
  A({ id: 'file.rename', run: async () => { const n = await promptDialog(t('dlg.rename'), t('dlg.name'), doc.project.name); if (n) doc.renameProject(n); } });
  A({ id: 'file.importAssets', run: async () => { const f = await pickFiles('', true); if (f.length) importFiles(f); } });
  A({ id: 'file.exportZip', run: () => exportZip() });
  A({ id: 'file.importZip', run: () => importZip() });
  A({ id: 'file.restoreBackup', run: () => restoreBackup() });
  A({ id: 'file.resetLayout', run: () => resetLayout() });
  A({ id: 'file.p0', run: () => { location.href = 'p0-check.html'; } });
  A({ id: 'edit.undo', short: 'short.undo', shortcuts: ['Mod+Z'], enabled: () => history.canUndo, run: () => history.undo() });
  A({ id: 'edit.redo', short: 'short.redo', shortcuts: ['Mod+Shift+Z', 'Mod+Y'], enabled: () => history.canRedo, run: () => history.redo() });
  A({ id: 'edit.add', shortcuts: ['Mod+D'], run: () => { const c = cmdAdd(doc); history.execute(c); selection.set([c.itemId]); } });
  A({ id: 'edit.delete', shortcuts: ['Delete', 'Backspace'], enabled: () => selection.count > 0, run: () => history.execute(cmdRemoveMany(doc, selection.ids)) });
  A({ id: 'edit.addScene', run: () => { history.execute(cmdAddScene(doc, ctx.mode)); selection.clear(); } });
  for (const m of MODES) A({ id: 'view.mode' + m, short: 'short.mode' + m, checked: () => ctx.mode === m, run: () => setMode(m) });
  A({ id: 'play.toggle', shortcuts: ['Mod+P'], short: 'short.play', checked: () => ctx.playing, run: async () => { if (ctx.player.running) ctx.player.stop(); else { await ctx.player.start(); if (ctx.player.running) dockSet[ctx.mode].dock.activate('game'); } } });
  A({ id: 'play.pause', short: 'short.pause', enabled: () => ctx.playing, checked: () => ctx.paused, run: () => ctx.player.togglePause() });
  A({ id: 'play.step', short: 'short.step', enabled: () => ctx.playing && ctx.paused, run: () => ctx.player.step() });
  for (const m of MODES) for (const tool of TOOLS[m]) A({ id: 'tool.' + tool, checked: () => ctx.tools[m] === tool, run: () => { ctx.tools[m] = tool; bus.emit('tool:changed'); } });
  A({ id: 'help.shortcuts', run: () => modal(t('modal.shortcuts'), actions.list().filter(a => a._sc.length).map(a => a.label + '  —  ' + a.shortcuts.map(s => formatShortcut(s, IS_MAC)).join(' / ')).join('\n')) });
  A({ id: 'help.about', run: () => modal(t('modal.about'), t('about.body')) });

  // ---- DOM ----
  const app = h('div', 'app'), menubar = h('div', 'menubar'), toolbar = h('div', 'toolbar'), docks = h('div', 'docks'), status = h('div', 'status');
  app.append(menubar, toolbar, docks, status); root.replaceChildren(app);
  let pop = null, popCloser = null;
  const closePop = () => { if (pop) pop.remove(); pop = null; if (popCloser) document.removeEventListener('pointerdown', popCloser, true); popCloser = null; };
  const tip = id => { const a = actions.get(id); return a.label + (a.shortcuts ? ' (' + formatShortcut(a.shortcuts[0], IS_MAC) + ')' : ''); };

  const MENUS = [
    ['menu.file', ['file.new', 'file.open', 'file.save', 'file.rename', '-', 'file.importAssets', '-', 'file.exportZip', 'file.importZip', 'file.restoreBackup', '-', 'file.resetLayout', 'file.p0']],
    ['menu.edit', ['edit.undo', 'edit.redo', '-', 'edit.add', 'edit.delete', 'edit.addScene']],
    ['menu.view', ['view.mode3d', 'view.mode2d', '-', 'play.toggle', 'play.pause', 'play.step']],
    ['menu.help', ['help.shortcuts', 'help.about']],
  ];
  for (const [key, items] of MENUS) {
    const b = h('button', 'mb', t(key));
    b.addEventListener('click', () => {
      const same = pop && pop.dataset.k === key; closePop(); if (same) return;
      pop = h('div', 'menu-pop'); pop.dataset.k = key;
      for (const id of items) {
        if (id === '-') { pop.append(h('div', 'sep')); continue; }
        const a = actions.get(id), r = h('div', 'mi' + (actions.isEnabled(id) ? '' : ' dis'));
        r.append(h('span', '', (actions.isChecked(id) ? '✔ ' : '') + a.label), h('span', 'sc', a.shortcuts ? formatShortcut(a.shortcuts[0], IS_MAC) : ''));
        r.addEventListener('click', () => { closePop(); actions.run(id); });
        pop.append(r);
      }
      document.body.append(pop);
      const r = b.getBoundingClientRect(); pop.style.left = Math.max(4, Math.min(innerWidth - pop.offsetWidth - 4, r.left)) + 'px'; pop.style.top = r.bottom + 'px';
      popCloser = e => { if (pop && !pop.contains(e.target) && !b.contains(e.target)) closePop(); };
      document.addEventListener('pointerdown', popCloser, true);
    });
    menubar.append(b);
  }
  const titleBtn = h('button', 'mb title'); titleBtn.addEventListener('click', () => actions.run('file.rename'));
  menubar.append(h('div', 'grow'), titleBtn);
  function drawTitle() {
    titleBtn.textContent = doc.project.name + '  ●' + t('save.' + saveState); titleBtn.dataset.state = saveState;
    document.title = doc.project.name + ' - ゲームエンジン';
  }
  bus.on('project:changed', drawTitle); bus.on('doc:changed', info => { if (info && info.kind === 'project-rename') drawTitle(); });

  const abtn = (id, label) => {
    const b = h('button', 'tb' + (actions.isChecked(id) ? ' on' : ''), label || t(actions.get(id).short)); b.title = tip(id); b.disabled = !actions.isEnabled(id);
    b.addEventListener('click', () => actions.run(id)); return b;
  };
  function drawToolbar() {
    toolbar.replaceChildren();
    const seg = h('div', 'seg'); for (const m of MODES) seg.append(abtn('view.mode' + m));
    const play = h('div', 'seg'); play.append(abtn('play.toggle', t(ctx.playing ? 'short.stop' : 'short.play')), abtn('play.pause'), abtn('play.step'));
    const tools = h('div', 'seg'); for (const tool of TOOLS[ctx.mode]) tools.append(abtn('tool.' + tool, t('act.tool.' + tool)));
    const hist = h('div', 'seg'); hist.append(abtn('edit.undo'), abtn('edit.redo'));
    toolbar.append(seg, play, tools, hist);
  }
  function drawStatus() {
    status.textContent = t('mode.' + ctx.mode) + '  |  ' + t('status.selected', { n: selection.count })
      + (history.undoLabel ? '  |  ' + t('status.last', { label: history.undoLabel }) : '')
      + (ctx.playing && ctx.stats ? '  |  ' + t('status.stats', { fps: ctx.stats.fps, frame: ctx.stats.frame }) : '');
  }
  for (const e of ['history:changed', 'selection:changed', 'mode:changed', 'tool:changed', 'play:changed', 'doc:changed']) bus.on(e, () => { drawToolbar(); drawStatus(); });
  bus.on('player:stats', drawStatus);

  // ---- モードごとのドック ----
  const dockSet = {}, isNarrow = () => innerWidth < 820;
  async function ensureDock(m) {
    if (dockSet[m]) return dockSet[m];
    const host = h('div', 'dockhost hidden'); docks.append(host);
    const panels = buildPanels(m, ctx), ids = Object.keys(panels);
    let layout = defaultLayout(m, isNarrow());
    try { const s = await S.get('editor-layout-' + m); if (isValidLayout(s, ids)) layout = s; } catch (_) { /* 保存層が使えなくても起動する */ }
    dockSet[m] = { host, dock: createDock(host, { panels, layout, onChange: l => S.put('editor-layout-' + m, l, { force: true }).catch(() => {}) }) };
    return dockSet[m];
  }
  async function setMode(m) {
    if (ctx.player.running && ctx.mode !== m) { ctx.player.stop(); Con.info(t('log.playStopMode')); }
    const d = await ensureDock(m);
    for (const k of MODES) if (dockSet[k]) dockSet[k].host.classList.toggle('hidden', k !== m);
    const changed = ctx.mode !== m; ctx.mode = m; doc.setMode(m);
    S.put('editor-mode', m, { force: true }).catch(() => {});
    if (changed) Con.info(t('log.mode', { mode: t('mode.' + m) }));
    bus.emit('mode:changed'); return d;
  }
  function resetLayout() {
    const l = defaultLayout(ctx.mode, isNarrow()); dockSet[ctx.mode].dock.setLayout(l);
    S.put('editor-layout-' + ctx.mode, l, { force: true }).catch(() => {}); Con.info(t('log.layoutReset'));
  }

  addEventListener('keydown', e => actions.handleKey(e));
  addEventListener('beforeunload', e => { if (dirty || saveState === 'saving') { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') save(); });

  // ---- 起動 ----
  Con.info(t('log.start'));
  try { await store.open(); } catch (e) {
    storeOk = false; setSave('none');
    Con.error('プロジェクトの保存層を開けません: ' + e.message, { guide: ['プライベートブラウズ中や、ブラウザの設定でサイトデータが無効な場合に起こります。', '保存はできませんが編集は続けられます(ZIP書き出しも保存層が必要なため使えません)。'] });
  }
  let restored = false;
  if (storeOk) {
    try {
      const lastId = await S.get('last-project');
      if (lastId) { doc.setProject(migrateProject(await store.load(lastId))); restored = true; Con.info(t('log.projectOpened', { name: doc.project.name })); }
    } catch (e) { Con.warn('前回のプロジェクトを開けなかったため、新しいプロジェクトで起動します: ' + e.message); }
    if (!restored) { try { await store.save(doc.project); S.put('last-project', doc.project.id, { force: true }).catch(() => {}); } catch (e) { storeOk = false; Con.error('保存層への書き込みに失敗しました: ' + e.message); } }
  }
  let saved = null; try { saved = await S.get('editor-mode'); } catch (_) { /* 既定値を使う */ }
  await setMode(MODES.includes(saved) ? saved : '3d');
  dirty = false; setSave(storeOk ? 'saved' : 'none'); drawToolbar(); drawStatus();
  return ctx;
}
