// 共通イベントバス。ハンドラ内の例外は握りつぶさず onError へ流す(他のハンドラは止めない)。
export class EventBus {
  constructor() { this.m = new Map(); this.onError = (e, evt) => console.error('[EventBus]', evt, e); }
  on(evt, fn) { let s = this.m.get(evt); if (!s) this.m.set(evt, (s = new Set())); s.add(fn); return () => this.off(evt, fn); }
  once(evt, fn) { const off = this.on(evt, (...a) => { off(); fn(...a); }); return off; }
  off(evt, fn) { const s = this.m.get(evt); if (s) { s.delete(fn); if (!s.size) this.m.delete(evt); } }
  emit(evt, ...a) {
    const s = this.m.get(evt); if (!s) return 0; let n = 0;
    for (const fn of [...s]) { try { fn(...a); n++; } catch (e) { this.onError(e, evt); } }
    return n;
  }
}
