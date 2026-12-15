// エンジン共通 Console。ライブラリ障害・実行エラーをここへ集約する。
const entries = [];
const subs = new Set();
function push(level, msg, extra) {
  const e = { t: new Date(), level, msg, extra };
  entries.push(e);
  if (entries.length > 500) entries.shift();
  subs.forEach(f => f(e));
  (console[level] || console.log)('[Engine] ' + msg);
  return e;
}
export const Con = {
  info: (m, x) => push('info', m, x),
  warn: (m, x) => push('warn', m, x),
  error: (m, x) => push('error', m, x),
  entries,
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
};
export function mountConsole(el) {
  const draw = e => {
    const d = document.createElement('div');
    d.className = 'c-' + e.level;
    d.textContent = e.t.toLocaleTimeString('ja-JP') + '  ' + e.msg;
    if (e.extra && e.extra.guide) {
      const ul = document.createElement('ul');
      for (const g of e.extra.guide) { const li = document.createElement('li'); li.textContent = g; ul.append(li); }
      d.append(ul);
    }
    el.append(d);
    el.scrollTop = el.scrollHeight;
  };
  Con.entries.forEach(draw);
  return Con.subscribe(draw);
}
if (typeof addEventListener === 'function') {
  addEventListener('error', e => Con.error('未処理エラー: ' + e.message));
  addEventListener('unhandledrejection', e => Con.error('未処理のPromise拒否: ' + ((e.reason && e.reason.message) || e.reason)));
}
