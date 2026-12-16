// アクション(メニュー・ツールバー・ショートカット共通の操作定義)。
// def: { id, label, short?, shortcuts?: ['Mod+Z'], enabled?(), checked?(), run() }
export function parseShortcut(s) {
  const p = s.split('+'), key = p.pop();
  return { mod: p.includes('Mod'), shift: p.includes('Shift'), alt: p.includes('Alt'), key: key.toLowerCase() };
}
export function matchShortcut(sc, e) {
  return sc.mod === !!(e.ctrlKey || e.metaKey) && sc.shift === !!e.shiftKey && sc.alt === !!e.altKey && sc.key === String(e.key).toLowerCase();
}
export function formatShortcut(s, mac = false) {
  return s.split('+').map(x => (x === 'Mod' ? (mac ? '⌘' : 'Ctrl') : x === 'Shift' ? (mac ? '⇧' : 'Shift') : x === 'Alt' ? (mac ? '⌥' : 'Alt') : x === 'Delete' ? 'Delete' : x.toUpperCase())).join(mac ? '' : '+');
}
const defaultTyping = e => { const t = e.target; return !!t && (['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName) || t.isContentEditable); };

export class ActionRegistry {
  constructor() { this.a = new Map(); }
  register(def) { this.a.set(def.id, { ...def, _sc: (def.shortcuts || []).map(parseShortcut) }); return this; }
  get(id) { const a = this.a.get(id); if (!a) throw new Error('未登録のアクション: ' + id); return a; }
  list() { return [...this.a.values()]; }
  isEnabled(id) { const a = this.get(id); return a.enabled ? !!a.enabled() : true; }
  isChecked(id) { const a = this.get(id); return a.checked ? !!a.checked() : false; }
  run(id) { if (!this.isEnabled(id)) return false; this.get(id).run(); return true; }
  handleKey(e, isTyping = defaultTyping) {
    if (isTyping(e)) return false; // 文字入力中はブラウザ標準の挙動を優先
    for (const a of this.a.values()) {
      if (a._sc.some(sc => matchShortcut(sc, e)) && this.isEnabled(a.id)) { e.preventDefault(); a.run(); return true; }
    }
    return false;
  }
}
