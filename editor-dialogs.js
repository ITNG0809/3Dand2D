// 共通ダイアログ(タッチ操作しやすい大きめのボタン)。
import { t } from './engine-i18n.js';
const h = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };

function frame(title) {
  const bg = h('div', 'modal-bg'), box = h('div', 'modal'); box.append(h('h3', '', title)); bg.append(box); document.body.append(bg);
  return { bg, box, close: () => bg.remove() };
}
export function modal(title, body) {
  const m = frame(title), close = h('button', 'tb', t('modal.close'));
  m.box.append(h('pre', '', body), close); close.addEventListener('click', m.close);
  m.bg.addEventListener('pointerdown', e => { if (e.target === m.bg) m.close(); });
}
export function promptDialog(title, label, initial = '') {
  return new Promise(res => {
    const m = frame(title), f = h('div', 'field'), input = h('input'), row = h('div', 'row'), ok = h('button', 'tb on', t('dlg.ok')), cancel = h('button', 'tb', t('dlg.cancel'));
    input.value = initial; f.append(h('label', '', label), input); row.append(cancel, ok); m.box.append(f, row);
    const end = v => { m.close(); res(v); };
    ok.addEventListener('click', () => end(input.value.trim() || null)); cancel.addEventListener('click', () => end(null));
    input.addEventListener('keydown', e => { if (e.key === 'Enter') ok.click(); }); input.focus(); input.select();
  });
}
export function confirmDialog(message, okLabel = t('dlg.ok')) {
  return new Promise(res => {
    const m = frame(t('dlg.confirm')), row = h('div', 'row'), ok = h('button', 'tb on', okLabel), cancel = h('button', 'tb', t('dlg.cancel'));
    row.append(cancel, ok); m.box.append(h('pre', '', message), row);
    const end = v => { m.close(); res(v); }; ok.addEventListener('click', () => end(true)); cancel.addEventListener('click', () => end(false));
  });
}
// プロジェクト一覧: onOpen(id) / onDelete(id) は呼び出し側が処理する。削除後は一覧を更新する。
export function projectListDialog({ list, currentId, onOpen, onDelete, fmtDate }) {
  const m = frame(t('dlg.open')), body = h('div', 'plist'), close = h('button', 'tb', t('modal.close'));
  m.box.append(body, close); close.addEventListener('click', m.close);
  async function draw() {
    body.replaceChildren(); const items = await list();
    if (!items.length) body.append(h('div', 'empty', t('dlg.noProjects')));
    for (const p of items) {
      const r = h('div', 'prow'), info = h('div', 'pinfo'), open = h('button', 'tb on', t('dlg.openBtn')), del = h('button', 'tb', t('dlg.deleteBtn'));
      info.append(h('div', '', p.name + (p.id === currentId ? '  ' + t('dlg.current') : '')), h('div', 'sub', fmtDate(p.updatedAt) + ' / ' + t('dlg.counts', { s: p.scenes, a: p.assets })));
      open.addEventListener('click', async () => { m.close(); await onOpen(p.id); });
      del.addEventListener('click', async () => { if (await onDelete(p)) draw(); });
      r.append(info, open, del); body.append(r);
    }
  }
  draw();
}
