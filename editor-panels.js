// エディターのパネル(中身)。モードごとに別インスタンスを作る(同じDOM要素を2つのドックに置けないため)。
import { t } from './engine-i18n.js';
import { Con, mountConsole } from './engine-console.js';
import { cmdRename } from './editor-doc.js';

const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const btn = (label, fn) => { const b = h('button', 'tb', label); b.addEventListener('click', fn); return b; };

function outliner(ctx, mode) {
  const root = h('div', 'panel'), sbar = h('div', 'pn-bar'), bar = h('div', 'pn-bar'), list = h('div'), sel = h('select', 'sel');
  const addScene = btn(t(mode === '3d' ? 'btn.addScene3d' : 'btn.addScene2d'), () => ctx.actions.run('edit.addScene'));
  sel.addEventListener('change', () => ctx.doc.setActiveScene(sel.value));
  sbar.append(sel, addScene);
  const add = btn(t('btn.add'), () => ctx.actions.run('edit.add')), del = btn(t('btn.delete'), () => ctx.actions.run('edit.delete'));
  bar.append(add, del); root.append(sbar, bar, list);
  const draw = () => {
    sel.replaceChildren();
    for (const s of ctx.doc.scenesOfKind(mode)) { const o = document.createElement('option'); o.value = s.id; o.textContent = s.name; sel.append(o); }
    sel.value = ctx.doc.project.active[mode];
    list.replaceChildren();
    del.disabled = !ctx.actions.isEnabled('edit.delete');
    if (!ctx.doc.items.length) list.append(h('div', 'empty', t('outliner.empty')));
    for (const it of ctx.doc.items) {
      const r = h('div', 'list-row' + (ctx.selection.has(it.id) ? ' sel' : ''), it.name);
      r.addEventListener('click', () => ctx.selection.set([it.id]));
      list.append(r);
    }
  };
  ctx.bus.on('doc:changed', draw); ctx.bus.on('selection:changed', draw); draw();
  return root;
}

function inspector(ctx) {
  const root = h('div', 'panel');
  let input = null;
  const draw = () => {
    const ids = ctx.selection.ids;
    if (ids.length === 1 && ctx.doc.get(ids[0])) {
      const it = ctx.doc.get(ids[0]);
      if (input && input.dataset.id === it.id) { if (document.activeElement !== input && input.value !== it.name) input.value = it.name; return; } // 入力中は作り直さない
      root.replaceChildren();
      const f = h('div', 'field'); f.append(h('label', '', t('inspector.name')));
      input = h('input'); input.value = it.name; input.dataset.id = it.id;
      input.addEventListener('input', () => { const cur = ctx.doc.get(it.id); if (cur && input.value !== cur.name) ctx.history.execute(cmdRename(ctx.doc, it.id, input.value)); });
      f.append(input);
      const g = h('div', 'field'); g.append(h('label', '', t('inspector.id')), h('div', 'sub', it.id));
      root.append(f, g);
    } else {
      input = null; root.replaceChildren();
      root.append(h('div', 'empty', ids.length > 1 ? t('inspector.multi', { n: ids.length }) : t('inspector.none')));
    }
  };
  ctx.bus.on('selection:changed', draw); ctx.bus.on('doc:changed', draw); draw();
  return root;
}

function viewport(ctx, mode) {
  const root = h('div', 'panel vp'), msg = h('div', 'vp-msg'), tool = h('div', 'sub');
  msg.append(h('div', '', t('viewport.' + mode)), tool); root.append(msg);
  const drawTool = () => { tool.textContent = t('viewport.tool', { tool: t('act.tool.' + ctx.tools[mode]) }); };
  ctx.bus.on('tool:changed', drawTool); drawTool();
  return root;
}

function gamePanel(ctx, mode) {
  const root = h('div', 'panel vp gamehost');
  root.append(h('div', 'vp-msg player-msg', t('player.idle')));
  ctx.player.attach(mode, root);
  return root;
}

function projectPanel(ctx) {
  const root = h('div', 'panel'), bar = h('div', 'pn-bar'), list = h('div'), preview = h('div', 'preview'), usage = h('div', 'sub usage');
  let selId = null, url = null, token = 0;
  const del = btn(t('assets.delete'), () => { if (selId) ctx.deleteAsset(selId); });
  bar.append(btn(t('assets.import'), () => ctx.actions.run('file.importAssets')), del); root.append(bar, list, preview, usage);
  const fmt = ctx.formatSize;
  async function drawPreview() {
    const my = ++token; if (url) { URL.revokeObjectURL(url); url = null; }
    preview.replaceChildren(); del.disabled = !selId; if (!selId) return;
    const rec = ctx.doc.project.assets.find(a => a.id === selId); if (!rec) return;
    let blob = null; try { blob = await ctx.store.getAsset(ctx.doc.project.id, selId); } catch (_) { /* 下で表示 */ }
    if (my !== token) return;
    if (!blob) { preview.append(h('div', 'empty', t('assets.missing'))); return; }
    if (rec.kind === 'image') { url = URL.createObjectURL(blob); const i = h('img'); i.src = url; preview.append(i); }
    else if (rec.kind === 'audio') { url = URL.createObjectURL(blob); const a = h('audio'); a.controls = true; a.src = url; preview.append(a); }
    else if (rec.kind === 'data') { const txt = await blob.slice(0, 2000).text(); if (my === token) preview.append(h('pre', '', txt)); }
    else preview.append(h('div', 'sub', t('assets.noPreview') + '(' + t('kind.' + rec.kind) + ' / ' + fmt(rec.size) + ')'));
  }
  const draw = () => {
    list.replaceChildren();
    const as = ctx.doc.project.assets; if (selId && !as.some(a => a.id === selId)) selId = null;
    if (!as.length) list.append(h('div', 'empty', t('assets.empty')));
    for (const a of as) {
      const r = h('div', 'list-row' + (a.id === selId ? ' sel' : ''));
      r.append(h('span', 'tag', t('kind.' + a.kind)), h('span', 'grow', a.name), h('span', 'sub', fmt(a.size)));
      r.addEventListener('click', () => { selId = a.id; draw(); });
      list.append(r);
    }
    drawPreview();
  };
  const drawUsage = async () => { const e = await ctx.estimate(); usage.textContent = e ? t('assets.usage', { used: fmt(e.usage || 0), quota: fmt(e.quota || 0) }) : ''; };
  const onChange = info => { const k = info && info.kind; if (k === 'load' || (k && k.startsWith('asset'))) { draw(); drawUsage(); } };
  ctx.bus.on('doc:changed', onChange);
  root.addEventListener('dragover', e => { e.preventDefault(); });
  root.addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer && e.dataTransfer.files.length) ctx.importFiles([...e.dataTransfer.files]); });
  draw(); drawUsage();
  return root;
}

function consolePanel() {
  const root = h('div', 'panel con'), bar = h('div', 'pn-bar'), log = h('div', 'con-log');
  bar.append(btn(t('console.clear'), () => { Con.entries.length = 0; log.replaceChildren(); }));
  root.append(bar, log); mountConsole(log);
  return root;
}

export function buildPanels(mode, ctx) {
  const P = (id, element) => ({ title: t('panel.' + mode + '.' + id), element });
  return {
    outliner: P('outliner', outliner(ctx, mode)),
    project: P('project', projectPanel(ctx)),
    view: P('view', viewport(ctx, mode)),
    game: P('game', gamePanel(ctx, mode)),
    inspector: P('inspector', inspector(ctx)),
    console: P('console', consolePanel()),
  };
}
