// ゲーム実行ホスト: プロジェクトのスナップショットを sandbox iframe 上のランタイムへ渡して再生する。
// iframe は allow-same-origin なしの隔離状態(エディターのデータやストレージへ直接触れない)。通信は postMessage のみ。
import { Con } from './engine-console.js';
import { t } from './engine-i18n.js';

let runtimeText = null;
async function loadRuntime() {
  if (runtimeText) return runtimeText;
  const r = await fetch('player-runtime.js', { cache: 'no-cache' });
  if (!r.ok) throw new Error('player-runtime.js を取得できません (HTTP ' + r.status + ')');
  runtimeText = await r.text();
  if (/<\/script/i.test(runtimeText)) throw new Error('player-runtime.js に </script> が含まれています');
  return runtimeText;
}
const pageFor = rt => '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<style>html,body{margin:0;height:100%;overflow:hidden;background:#000}canvas{display:block;width:100%;height:100%}</style></head>'
  + '<body><canvas id="c"></canvas><script>' + rt + '<\/script></body></html>';

export class Player {
  constructor(ctx) {
    this.ctx = ctx; this.hosts = {}; this.frame = null; this.hostMode = null;
    addEventListener('message', e => this.onMessage(e));
  }
  attach(mode, host) { this.hosts[mode] = host; }
  get running() { return !!this.frame; }
  async start() {
    if (this.frame) return;
    const { ctx } = this, mode = ctx.mode, host = this.hosts[mode];
    if (!host) { Con.error('ゲーム画面が見つかりません'); return; }
    let rt; try { rt = await loadRuntime(); } catch (e) { Con.error('ランタイムの読み込みに失敗: ' + e.message, { guide: ['player-runtime.js が index.html と同じ場所にあるか確認してください。'] }); return; }
    const assets = {};
    for (const a of ctx.doc.project.assets) { try { const b = await ctx.store.getAsset(ctx.doc.project.id, a.id); if (b) assets[a.id] = b; } catch (_) { /* 取れないアセットはスキップ */ } }
    const f = document.createElement('iframe');
    f.className = 'player-frame'; f.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
    f.addEventListener('load', () => {
      f.contentWindow.postMessage({ type: 'init', project: JSON.parse(JSON.stringify(ctx.doc.project)), sceneId: ctx.doc.project.active[mode], mode, assets }, '*');
    }, { once: true });
    f.srcdoc = pageFor(rt);
    host.querySelector('.player-msg').classList.add('hidden'); host.append(f);
    this.frame = f; this.hostMode = mode; ctx.playing = true; ctx.paused = false;
    Con.info(t('log.play')); ctx.bus.emit('play:changed');
  }
  stop() {
    if (!this.frame) return;
    this.frame.remove(); this.frame = null;
    const host = this.hosts[this.hostMode]; if (host) host.querySelector('.player-msg').classList.remove('hidden');
    this.ctx.playing = false; this.ctx.paused = false; Con.info(t('log.stop')); this.ctx.bus.emit('play:changed');
  }
  send(m) { if (this.frame && this.frame.contentWindow) this.frame.contentWindow.postMessage(m, '*'); }
  togglePause() { if (!this.frame) return; this.ctx.paused = !this.ctx.paused; this.send({ type: this.ctx.paused ? 'pause' : 'resume' }); this.ctx.bus.emit('play:changed'); }
  step() { if (this.frame && this.ctx.paused) this.send({ type: 'step' }); }
  onMessage(e) {
    if (!this.frame || e.source !== this.frame.contentWindow) return; // 別のウィンドウからのメッセージは無視
    const m = e.data; if (!m || typeof m.type !== 'string') return;
    if (m.type === 'log') (m.level === 'error' ? Con.error : m.level === 'warn' ? Con.warn : Con.info)(t('log.gamePrefix') + ': ' + String(m.msg).slice(0, 2000));
    else if (m.type === 'stats') { this.ctx.stats = m; this.ctx.bus.emit('player:stats'); }
    else if (m.type === 'ready') Con.info(t('log.gameReady'));
  }
}
