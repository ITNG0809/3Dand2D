// 選択状態。変更時に 'selection:changed' を発行する。
export class Selection {
  constructor(bus) { this.bus = bus; this.s = []; }
  get ids() { return [...this.s]; }
  get count() { return this.s.length; }
  has(id) { return this.s.includes(id); }
  set(ids) {
    const n = [...new Set(ids)];
    if (n.length === this.s.length && n.every((v, i) => v === this.s[i])) return;
    this.s = n; this.bus.emit('selection:changed', this.ids);
  }
  add(id) { this.set([...this.s, id]); }
  toggle(id) { this.set(this.has(id) ? this.s.filter(x => x !== id) : [...this.s, id]); }
  clear() { this.set([]); }
  prune(existing) { const e = new Set(existing); this.set(this.s.filter(x => e.has(x))); } // 削除/Undoで消えたIDを外す
}
