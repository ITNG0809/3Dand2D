// Undo/Redo(コマンドパターン)。コマンド: { label, do(), undo(), mergeKey?, absorb?(next) }
// 同じ mergeKey の連続操作(文字入力など)は時間窓内なら absorb で1つの操作にまとめる。
export class CommandManager {
  constructor({ limit = 200, mergeWindow = 800, onChange = () => {}, now = () => Date.now() } = {}) {
    this.u = []; this.r = []; this.limit = limit; this.win = mergeWindow; this.onChange = onChange; this.now = now;
  }
  get canUndo() { return this.u.length > 0; }
  get canRedo() { return this.r.length > 0; }
  get undoLabel() { const e = this.u[this.u.length - 1]; return e ? e.cmd.label : ''; }
  get redoLabel() { const e = this.r[this.r.length - 1]; return e ? e.cmd.label : ''; }
  execute(cmd) {
    cmd.do();
    const t = this.now(), last = this.u[this.u.length - 1];
    let merged = false;
    if (last && cmd.mergeKey && last.cmd.mergeKey === cmd.mergeKey && t - last.t < this.win && typeof last.cmd.absorb === 'function' && last.cmd.absorb(cmd)) { last.t = t; merged = true; }
    else { this.u.push({ cmd, t }); if (this.u.length > this.limit) this.u.shift(); }
    this.r.length = 0;
    this.onChange('execute', cmd, { merged });
    return cmd;
  }
  undo() {
    const e = this.u.pop(); if (!e) return false;
    e.cmd.undo(); this.r.push(e);
    const l = this.u[this.u.length - 1]; if (l) l.t = -Infinity; // undo後の入力を過去の操作に混ぜない
    this.onChange('undo', e.cmd, {}); return true;
  }
  redo() {
    const e = this.r.pop(); if (!e) return false;
    e.cmd.do(); e.t = -Infinity; this.u.push(e);
    this.onChange('redo', e.cmd, {}); return true;
  }
  clear() { this.u.length = 0; this.r.length = 0; this.onChange('clear', null, {}); }
}
export function composite(label, cmds) {
  return { label, do() { for (const c of cmds) c.do(); }, undo() { for (let i = cmds.length - 1; i >= 0; i--) cmds[i].undo(); } };
}
