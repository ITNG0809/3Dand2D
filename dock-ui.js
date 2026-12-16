// ドッキングUI(タッチ対応・外部ライブラリなし)。Pointer Events でタブのドラッグ/境界線の移動を行い、
// ドラッグできない環境向けに、タップだけで操作できる「⋮」メニュー(分割して移動/他のタブへ移動)も備える。
import { movePanel, resize, setActive, allGroups, findGroup, findNode } from './dock-layout.js';

const CSS = `
.dk-root{width:100%;height:100%;display:flex;background:#0e1013;color:#e6e8ec;font:14px/1.4 system-ui,"Hiragino Sans","Noto Sans JP",sans-serif;user-select:none;-webkit-user-select:none}
.dk-split{display:flex;flex:1 1 0;min-width:0;min-height:0;width:100%;height:100%}
.dk-row{flex-direction:row}.dk-col{flex-direction:column}
.dk-cell{display:flex;min-width:0;min-height:0;overflow:hidden}
.dk-gutter{flex:0 0 12px;background:#2c313a;touch-action:none}
.dk-row>.dk-gutter{cursor:col-resize}.dk-col>.dk-gutter{cursor:row-resize}
.dk-gutter.on,.dk-gutter:hover{background:#2d5bd6}
.dk-group{flex:1 1 0;display:flex;flex-direction:column;min-width:0;min-height:0;background:#1c1f25}
.dk-tabs{display:flex;flex:0 0 auto;background:#14161a;border-bottom:1px solid #2c313a;overflow:hidden}
.dk-tab{min-height:40px;padding:0 14px;display:flex;align-items:center;white-space:nowrap;color:#9aa3b2;touch-action:none;cursor:grab;border-right:1px solid #2c313a}
.dk-tab.act{color:#e6e8ec;background:#1c1f25;box-shadow:inset 0 -2px #2d5bd6}
.dk-sp{flex:1}
.dk-mb{min-width:44px;display:flex;align-items:center;justify-content:center;color:#9aa3b2;cursor:pointer;font-size:18px}
.dk-body{flex:1 1 0;min-height:0;overflow:auto;position:relative}
.dk-ghost{position:fixed;left:0;top:0;z-index:9999;pointer-events:none;padding:8px 14px;background:#2d5bd6;color:#fff;border-radius:6px;opacity:.9}
.dk-drop{position:fixed;z-index:9998;pointer-events:none;background:rgba(45,91,214,.35);border:2px solid #2d5bd6;border-radius:4px}
.dk-pop{position:fixed;z-index:9999;background:#1c1f25;border:1px solid #2c313a;border-radius:8px;padding:4px;min-width:220px;box-shadow:0 6px 24px rgba(0,0,0,.5)}
.dk-pop div{min-height:44px;padding:0 14px;display:flex;align-items:center;border-radius:6px;cursor:pointer}
.dk-pop div:hover{background:#2c313a}.dk-pop .dk-dis{opacity:.4;pointer-events:none}
`;
const el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

export function createDock(root, { panels, layout, onChange = () => {} }) {
  if (!document.getElementById('dk-css')) { const s = el('style'); s.id = 'dk-css'; s.textContent = CSS; document.head.append(s); }
  root.classList.add('dk-root');
  let L = layout, pop = null, popCloser = null;
  const commit = nl => { L = nl; render(); onChange(L); };

  function closePop() { if (pop) pop.remove(); pop = null; if (popCloser) document.removeEventListener('pointerdown', popCloser, true); popCloser = null; }
  function render() { closePop(); root.replaceChildren(L.root ? build(L.root) : ''); }

  function build(n) {
    if (n.type === 'tabs') return buildGroup(n);
    const s = el('div', 'dk-split dk-' + n.dir), cells = [];
    n.children.forEach((c, i) => {
      if (i > 0) s.append(gutter(n, i - 1, s, cells));
      const cell = el('div', 'dk-cell'); cell.style.flex = n.sizes[i] + ' 1 0px'; cell.append(build(c)); cells.push(cell); s.append(cell);
    });
    return s;
  }
  function gutter(n, i, splitEl, cells) {
    const g = el('div', 'dk-gutter');
    g.addEventListener('pointerdown', e => {
      e.preventDefault(); g.setPointerCapture(e.pointerId); g.classList.add('on');
      const horiz = n.dir === 'row', r = splitEl.getBoundingClientRect(), total = (horiz ? r.width : r.height) || 1, start = horiz ? e.clientX : e.clientY, base = L;
      let cur = base;
      const mv = ev => {
        cur = resize(base, n.id, i, ((horiz ? ev.clientX : ev.clientY) - start) / total);
        const s = findNode(cur, n.id); cells.forEach((c, k) => { c.style.flex = s.sizes[k] + ' 1 0px'; });
      };
      const up = () => { g.removeEventListener('pointermove', mv); g.removeEventListener('pointerup', up); g.removeEventListener('pointercancel', up); g.classList.remove('on'); L = cur; onChange(L); };
      g.addEventListener('pointermove', mv); g.addEventListener('pointerup', up); g.addEventListener('pointercancel', up);
    });
    return g;
  }
  function buildGroup(n) {
    const g = el('div', 'dk-group'); g.dataset.gid = n.id;
    const bar = el('div', 'dk-tabs');
    for (const pid of n.panels) {
      const t = el('div', 'dk-tab' + (pid === n.active ? ' act' : '')); t.textContent = panels[pid].title; bindTab(t, pid); bar.append(t);
    }
    bar.append(el('div', 'dk-sp'));
    const mb = el('div', 'dk-mb'); mb.textContent = '⋮'; mb.title = 'パネルの移動メニュー'; mb.addEventListener('click', e => openMenu(e, n)); bar.append(mb);
    const body = el('div', 'dk-body'); if (n.active && panels[n.active]) body.append(panels[n.active].element);
    g.append(bar, body); return g;
  }

  function hitTest(x, y) {
    const e = document.elementFromPoint(x, y), g = e && e.closest('.dk-group');
    if (!g || !root.contains(g)) return null;
    const r = g.getBoundingClientRect(), hb = g.querySelector('.dk-tabs').getBoundingClientRect();
    let zone = 'center';
    if (y > hb.bottom) {
      const dl = (x - r.left) / r.width, dr = 1 - dl, dt = (y - r.top) / r.height, db = 1 - dt, m = Math.min(dl, dr, dt, db);
      if (m < 0.28) zone = m === dl ? 'left' : m === dr ? 'right' : m === dt ? 'top' : 'bottom';
    }
    return { gid: g.dataset.gid, zone, rect: r };
  }
  function showOverlay(ov, hit) {
    if (!hit) { ov.style.display = 'none'; return; }
    const r = hit.rect; let l = r.left, t = r.top, w = r.width, h = r.height;
    if (hit.zone === 'left') w /= 2; else if (hit.zone === 'right') { l += w / 2; w /= 2; } else if (hit.zone === 'top') h /= 2; else if (hit.zone === 'bottom') { t += h / 2; h /= 2; }
    Object.assign(ov.style, { display: 'block', left: l + 'px', top: t + 'px', width: w + 'px', height: h + 'px' });
  }
  function bindTab(t, pid) {
    t.addEventListener('pointerdown', e => {
      if (e.button > 0) return;
      t.setPointerCapture(e.pointerId);
      const sx = e.clientX, sy = e.clientY; let ghost = null, ov = null, hit = null;
      const mv = ev => {
        if (!ghost) {
          if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
          ghost = el('div', 'dk-ghost'); ghost.textContent = panels[pid].title; ov = el('div', 'dk-drop'); ov.style.display = 'none'; document.body.append(ghost, ov);
        }
        ghost.style.transform = 'translate(' + (ev.clientX + 12) + 'px,' + (ev.clientY + 12) + 'px)';
        hit = hitTest(ev.clientX, ev.clientY); showOverlay(ov, hit);
      };
      const end = cancel => {
        t.removeEventListener('pointermove', mv); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', cn);
        if (ghost) { ghost.remove(); ov.remove(); if (!cancel && hit) commit(movePanel(L, pid, hit.gid, hit.zone)); }
        else if (!cancel) { const g = findGroup(L, pid); if (g && g.active !== pid) commit(setActive(L, pid)); }
      };
      const up = () => end(false), cn = () => end(true);
      t.addEventListener('pointermove', mv); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', cn);
    });
  }
  function openMenu(e, n) {
    closePop();
    const pid = n.active; if (!pid) return;
    pop = el('div', 'dk-pop');
    const add = (label, fn, dis) => { const d = el('div', dis ? 'dk-dis' : ''); d.textContent = label; d.addEventListener('click', () => { closePop(); fn(); }); pop.append(d); };
    const multi = n.panels.length > 1;
    for (const [label, z] of [['左に分割して移動', 'left'], ['右に分割して移動', 'right'], ['上に分割して移動', 'top'], ['下に分割して移動', 'bottom']]) add(label, () => commit(movePanel(L, pid, n.id, z)), !multi);
    for (const g of allGroups(L)) if (g.id !== n.id && g.active) add('「' + panels[g.active].title + '」のタブへ移動', () => commit(movePanel(L, pid, g.id, 'center')));
    document.body.append(pop);
    const b = e.currentTarget.getBoundingClientRect();
    pop.style.left = Math.max(4, Math.min(innerWidth - pop.offsetWidth - 4, b.right - pop.offsetWidth)) + 'px';
    pop.style.top = Math.max(4, Math.min(innerHeight - pop.offsetHeight - 4, b.bottom)) + 'px';
    popCloser = ev => { if (pop && !pop.contains(ev.target) && !e.currentTarget.contains(ev.target)) closePop(); };
    document.addEventListener('pointerdown', popCloser, true);
  }

  render();
  return { render, getLayout: () => L, setLayout: l => { L = l; render(); }, activate: pid => { const g = findGroup(L, pid); if (g && g.active !== pid) commit(setActive(L, pid)); }, move: (pid, gid, zone) => commit(movePanel(L, pid, gid, zone)), destroy: () => { closePop(); root.replaceChildren(); } };
}
