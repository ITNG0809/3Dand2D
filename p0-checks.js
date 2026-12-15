// P0: 各ライブラリの「読み込み」と「最小の実動作」を確認する。run(box) は結果の説明文字列を返し、失敗時は throw する。
import { loadLib } from './lib-loader.js';
import { createDock } from './dock-ui.js';
import { createLayout, split, tabs } from './dock-layout.js';
import * as S from './safe-storage.js';
import { collectLibraries } from './lib-bundler.js';

const canvas = (box, w = 160, h = 100) => { const c = document.createElement('canvas'); c.width = w; c.height = h; box.append(c); return c; };
const rapierRest = (R, dim) => {
  const w = new R.World(dim === 3 ? { x: 0, y: -9.81, z: 0 } : { x: 0, y: -9.81 });
  w.createCollider(dim === 3 ? R.ColliderDesc.cuboid(10, 0.1, 10) : R.ColliderDesc.cuboid(10, 0.1));
  const b = w.createRigidBody((dim === 3 ? R.RigidBodyDesc.dynamic().setTranslation(0, 3, 0) : R.RigidBodyDesc.dynamic().setTranslation(0, 3)));
  w.createCollider(R.ColliderDesc.ball(0.5), b);
  for (let i = 0; i < 240; i++) w.step();
  const y = b.translation().y;
  if (!(y > 0.4 && y < 0.8)) throw new Error('落下・接地の結果が不正 y=' + y.toFixed(2));
  return '球が地面に停止 y=' + y.toFixed(2);
};

export const CHECKS = [
  { id: 'env', title: 'ブラウザ環境', run: async () => {
    const f = {
      importmap: HTMLScriptElement.supports ? HTMLScriptElement.supports('importmap') : '不明',
      WebGL2: !!document.createElement('canvas').getContext('webgl2'), WebGPU: !!navigator.gpu, IndexedDB: !!window.indexedDB,
      FileSystemAccess: !!window.showDirectoryPicker, OPFS: !!(navigator.storage && navigator.storage.getDirectory),
      WebAudio: !!(window.AudioContext || window.webkitAudioContext), Gamepad: !!navigator.getGamepads,
      タッチ点数: navigator.maxTouchPoints, crossOriginIsolated: !!self.crossOriginIsolated,
    };
    const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
    if (f.importmap === false || !f.WebGL2 || !f.IndexedDB) throw new Error('必須機能(importmap / WebGL2 / IndexedDB)が不足しています');
    return Object.entries(f).map(([k, v]) => k + ':' + v).join(' / ') + (est ? ' / 保存容量の目安 ' + Math.round(est.quota / 1048576) + 'MB' : '');
  } },

  { id: 'three', title: 'Three.js (WebGL2描画)', run: async box => {
    const T = await loadLib('three');
    const r = new T.WebGLRenderer({ canvas: canvas(box), antialias: true });
    if (!r.capabilities.isWebGL2) throw new Error('WebGL2 が使えません');
    const s = new T.Scene(), cam = new T.PerspectiveCamera(50, 1.6, 0.1, 50);
    cam.position.z = 3;
    const m = new T.Mesh(new T.BoxGeometry(), new T.MeshNormalMaterial());
    m.rotation.set(0.5, 0.7, 0); s.add(m); r.render(s, cam);
    return 'r' + T.REVISION + ' / WebGL2 描画OK';
  } },

  { id: 'three-addons', title: 'Three.js アドオン (GLTFLoader / OrbitControls / TransformControls)', run: async box => {
    const T = await loadLib('three');
    const { GLTFLoader } = await loadLib('three/addons/loaders/GLTFLoader.js');
    const { OrbitControls } = await loadLib('three/addons/controls/OrbitControls.js');
    const { TransformControls } = await loadLib('three/addons/controls/TransformControls.js');
    const c = canvas(box, 8, 8), cam = new T.PerspectiveCamera();
    new OrbitControls(cam, c).dispose();
    const tc = new TransformControls(cam, c); tc.dispose();
    if (typeof new GLTFLoader().parse !== 'function') throw new Error('GLTFLoader が不正です');
    return 'three本体と同一インスタンスで動作(importmap解決OK)';
  } },

  { id: 'rapier3d', title: 'Rapier3D (WASM物理)', run: async () => {
    const m = await loadLib('@dimforge/rapier3d-compat'); const R = m.default || m;
    await R.init(); return 'v' + (R.version ? R.version() : '?') + ' / ' + rapierRest(R, 3);
  } },
  { id: 'rapier2d', title: 'Rapier2D (WASM物理)', run: async () => {
    const m = await loadLib('@dimforge/rapier2d-compat'); const R = m.default || m;
    await R.init(); return 'v' + (R.version ? R.version() : '?') + ' / ' + rapierRest(R, 2);
  } },

  { id: 'pixi', title: 'PixiJS (2D描画)', run: async box => {
    const P = await loadLib('pixi.js');
    const app = new P.Application();
    await app.init({ width: 160, height: 100, preference: 'webgl', background: '#223' });
    box.append(app.canvas);
    app.stage.addChild(new P.Graphics().rect(20, 20, 60, 40).fill(0xffaa33));
    app.render();
    return 'v' + P.VERSION + ' / renderer: ' + app.renderer.name;
  } },

  { id: 'ui', title: 'UI基盤 (Preact + htm + Signals)', run: async box => {
    const { h, render } = await loadLib('preact');
    const { signal } = await loadLib('@preact/signals');
    const html = (await loadLib('htm')).default.bind(h);
    await loadLib('preact/hooks');
    const n = signal(0);
    const C = () => html`<button onClick=${() => n.value++}>カウント ${n}</button>`;
    render(html`<${C} />`, box);
    box.querySelector('button').click();
    await new Promise(r => setTimeout(r, 30));
    if (!box.textContent.includes('カウント 1')) throw new Error('Signalsによる再描画が動作しません: ' + box.textContent);
    return 'クリックでSignalが更新され再描画OK';
  } },

  { id: 'fflate', title: 'fflate (ZIP圧縮・展開)', run: async () => {
    const { zipSync, unzipSync, strToU8, strFromU8 } = await loadLib('fflate');
    const back = strFromU8(unzipSync(zipSync({ 'a/日本語.txt': strToU8('こんにちは') }))['a/日本語.txt']);
    if (back !== 'こんにちは') throw new Error('往復結果が不一致');
    return '日本語ファイル名・内容の往復OK';
  } },

  { id: 'codemirror', title: 'CodeMirror 6 (スクリプトエディター)', run: async box => {
    const { EditorView, basicSetup } = await loadLib('codemirror');
    const { javascript } = await loadLib('@codemirror/lang-javascript');
    new EditorView({ doc: '// 日本語コメント\nlet hp = 100;', extensions: [basicSetup, javascript()], parent: box });
    return 'エディター生成OK(タブレットで日本語入力を手動確認してください)';
  } },

  { id: 'dock', title: '自作ドッキングUI (タッチ対応・外部ライブラリなし)', run: async box => {
    const el = document.createElement('div'); el.style.cssText = 'height:200px;width:100%'; box.append(el);
    const mk = t => { const e = document.createElement('div'); e.style.padding = '8px'; e.textContent = t; return { title: t, element: e }; };
    const dock = createDock(el, { panels: { a: mk('Hierarchy'), b: mk('Scene'), c: mk('Inspector') }, layout: createLayout(split('s1', 'row', [tabs('g1', ['a']), tabs('g2', ['b']), tabs('g3', ['c'])])) });
    const cnt = () => el.querySelectorAll('.dk-group').length, n1 = cnt();
    dock.move('c', 'g2', 'center'); const n2 = cnt();
    dock.move('c', 'g1', 'bottom'); const n3 = cnt();
    if (n1 !== 3 || n2 !== 2 || n3 !== 3) throw new Error('グループ数が想定外: ' + [n1, n2, n3].join('/'));
    return '分割・統合OK。※タブのドラッグ移動は dock-demo.html で指/ペンによるタッチ操作を確認してください';
  } },

  { id: 'sandbox', title: 'ゲーム実行用 iframe サンドボックス', run: async () => {
    const origin = await new Promise((res, rej) => {
      const f = document.createElement('iframe');
      f.sandbox = 'allow-scripts'; f.style.display = 'none';
      f.srcdoc = '<script>parent.postMessage({p0:String(location.origin)},"*")<\/script>';
      const t = setTimeout(() => rej(new Error('iframeから応答がありません')), 4000);
      const on = e => { if (e.source === f.contentWindow && e.data && e.data.p0) { clearTimeout(t); removeEventListener('message', on); f.remove(); res(e.data.p0); } };
      addEventListener('message', on); document.body.append(f);
    });
    return 'postMessage通信OK / iframe origin=' + origin + '(エディターのデータへ直接触れない隔離状態)';
  } },

  { id: 'storage', title: 'CDN障害時のデータ保護 (IndexedDB)', run: async () => {
    const key = 'p0-sentinel';
    await S.put(key, { savedAt: Date.now(), note: '既存プロジェクトの代わり' }, { force: true });
    try { await loadLib('this-library-does-not-exist', { expectFail: true, timeout: 5000 }); } catch (_) { /* 想定内 */ }
    S.setSafeMode(true);
    const kept = await S.get(key);
    let refused = false;
    try { await S.put(key, { broken: true }); } catch (_) { refused = true; }
    S.setSafeMode(false);
    const after = await S.get(key);
    if (!kept || !after || after.broken) throw new Error('データが失われた/上書きされました');
    if (!refused) throw new Error('セーフモードが上書きを拒否しませんでした');
    return 'ライブラリ失敗後もデータ保持 / セーフモードで上書き拒否OK';
  } },

  { id: 'export', title: '書き出し用ライブラリ同梱の事前確認 (fflateで試験)', run: async () => {
    const r = await collectLibraries({ ids: ['fflate'], styles: false });
    const kb = [...r.files.values()].reduce((a, b) => a + b.length, 0) / 1024;
    return r.files.size + 'ファイル / ' + kb.toFixed(0) + 'KB を取得しZIP内パスへ再配置可能(CORS OK)';
  } },
];
