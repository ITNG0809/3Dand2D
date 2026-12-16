// node player-runtime.test.mjs — ランタイムを疑似DOM上で動かし、ループ・一時停止・コマ送り・ログ転送を検査する
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const posts = [], listeners = {}; let raf = null;
const g2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
const parent = { postMessage: m => posts.push(m) };
const ctx = vm.createContext({
  console: { log() {}, info() {}, warn() {}, error() {} }, parent, innerWidth: 800, innerHeight: 600, devicePixelRatio: 1,
  document: { getElementById: () => ({ getContext: () => g2d, width: 0, height: 0 }) },
  requestAnimationFrame: cb => { raf = cb; }, createImageBitmap: async () => ({}),
  addEventListener: (k, fn) => { listeners[k] = fn; },
});
vm.runInContext(fs.readFileSync(new URL('./player-runtime.js', import.meta.url), 'utf8'), ctx);
let ts = 0; const frames = n => { for (let i = 0; i < n; i++) { ts += 1000 / 60; raf(ts); } };
const send = m => listeners.message({ source: parent, data: m });
const lastStats = () => [...posts].reverse().find(p => p.type === 'stats');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('起動時に ready を通知する', () => assert.ok(posts.some(p => p.type === 'ready')));
t('init後にゲームループが進み stats を送る', () => {
  send({ type: 'init', mode: '3d', sceneId: 's1', assets: {}, project: { name: 'P', assets: [], scenes: [{ id: 's1', name: 'シーン 1', kind: '3d', objects: [{ id: 'o1', name: 'A' }] }] } });
  frames(65); const s = lastStats(); assert.ok(s, 'stats が送られる'); assert.ok(s.frame >= 55 && s.frame <= 66, 'frame=' + s.frame);
});
t('一時停止でフレームが進まず、コマ送りで1フレームずつ進む', () => {
  send({ type: 'pause' }); frames(40); const a = (lastStats() || {}).frame;
  send({ type: 'step' }); send({ type: 'step' }); frames(40);
  const b = (lastStats() || {}).frame; assert.equal(b - a, 2, '停止中の2回のstep');
});
t('再開で再びフレームが進む', () => { const a = lastStats().frame; send({ type: 'resume' }); frames(120); assert.ok(lastStats().frame - a >= 80, '再開後に進む'); });
t('console出力と実行時エラーをエディターへ転送する', () => {
  ctx.console.info('hello'); ctx.console.error('bad'); listeners.error({ message: 'oops', lineno: 3 });
  const logs = posts.filter(p => p.type === 'log'); assert.ok(logs.some(l => l.level === 'info' && l.msg === 'hello')); assert.ok(logs.some(l => l.level === 'error' && l.msg === 'bad')); assert.ok(logs.some(l => /oops/.test(l.msg)));
});
t('親以外からのメッセージは無視する', () => { const before = lastStats().frame; listeners.message({ source: {}, data: { type: 'pause' } }); frames(30); assert.ok(lastStats().frame > before); });
console.log(n + ' runtime tests passed');
