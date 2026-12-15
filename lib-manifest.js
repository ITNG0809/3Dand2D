// ライブラリ定義(URL・バージョンの唯一の管理場所)。クラシックスクリプトとして最初に読み込む。
// 方式: cdn(既定) / mirror(別CDN) / vendor(ルート直下の vendor__*.js を使用。ZIP書き出しで生成)。
// フォルダは使わない(全ファイルをルート直下に置く)。 ?libs=mirror 等で切替。
// 障害シミュレーション: ?fail=three,pixi.js
(function (g) {
  'use strict';
  const HOSTS = { cdn: 'https://cdn.jsdelivr.net/npm/', mirror: 'https://unpkg.com/', esm: 'https://esm.sh/' };
  // ver は必ず完全固定(1.2.3形式)。^ や latest は禁止(tests で検査)。
  // esm:true は変換配信(複数ファイルの依存を自動解決)。via:'esmsh' なら esm.sh が主、jsDelivr(+esm)が mirror。未指定は逆。
  // CodeMirror は jsDelivr(+esm) だと lang-javascript が読み込めなかったため esm.sh を主にした(P0結果)。
  const LIBS = [
    { id: 'three', pkg: 'three', ver: '0.170.0', file: 'build/three.module.js' },
    { id: 'three/addons/loaders/GLTFLoader.js', pkg: 'three', ver: '0.170.0', file: 'examples/jsm/loaders/GLTFLoader.js' },
    { id: 'three/addons/controls/OrbitControls.js', pkg: 'three', ver: '0.170.0', file: 'examples/jsm/controls/OrbitControls.js' },
    { id: 'three/addons/controls/TransformControls.js', pkg: 'three', ver: '0.170.0', file: 'examples/jsm/controls/TransformControls.js' },
    { id: '@dimforge/rapier3d-compat', pkg: '@dimforge/rapier3d-compat', ver: '0.14.0', file: 'rapier.es.js' },
    { id: '@dimforge/rapier2d-compat', pkg: '@dimforge/rapier2d-compat', ver: '0.14.0', file: 'rapier.es.js' },
    { id: 'pixi.js', pkg: 'pixi.js', ver: '8.6.6', file: 'dist/pixi.min.mjs' },
    { id: 'preact', pkg: 'preact', ver: '10.25.4', file: 'dist/preact.module.js' },
    { id: 'preact/hooks', pkg: 'preact', ver: '10.25.4', file: 'hooks/dist/hooks.module.js' },
    { id: '@preact/signals-core', pkg: '@preact/signals-core', ver: '1.8.0', file: 'dist/signals-core.module.js' },
    { id: '@preact/signals', pkg: '@preact/signals', ver: '1.3.1', file: 'dist/signals.module.js' },
    { id: 'htm', pkg: 'htm', ver: '3.1.1', file: 'dist/htm.module.js' },
    { id: 'fflate', pkg: 'fflate', ver: '0.8.2', file: 'esm/browser.js' },
    { id: 'codemirror', pkg: 'codemirror', ver: '6.0.1', esm: true, via: 'esmsh' },
    { id: '@codemirror/lang-javascript', pkg: '@codemirror/lang-javascript', ver: '6.2.2', esm: true, via: 'esmsh' },
    { id: 'dockview-core', pkg: 'dockview-core', ver: '1.17.0', esm: true },
  ];
  const STYLES = [{ id: 'dockview.css', pkg: 'dockview-core', ver: '1.17.0', file: 'dist/styles/dockview.css' }];

  // フォルダを使わないため、URLを平坦なファイル名に変換する(例: vendor__cdn.jsdelivr.net__npm__three@0.170.0__build__three.module.js)
  function localName(url) {
    const u = new URL(url);
    let n = 'vendor__' + (u.host + u.pathname).replace(/\//g, '__').replace(/\+/g, '_');
    if (!/\.(m?js|cjs|css|json|wasm)$/i.test(n)) n += '.js';
    return n;
  }
  function urlOf(lib, mode) {
    if (mode === 'vendor') return './' + localName(urlOf(lib, 'cdn'));
    const at = lib.pkg + '@' + lib.ver;
    if (lib.esm) {
      const esmsh = HOSTS.esm + at, jsd = HOSTS.cdn + at + '/+esm';
      return (lib.via === 'esmsh') === (mode !== 'mirror') ? esmsh : jsd;
    }
    return (mode === 'mirror' ? HOSTS.mirror : HOSTS.cdn) + at + '/' + lib.file;
  }
  function modeFromSearch(search) {
    const m = new URLSearchParams(search).get('libs');
    return ['cdn', 'mirror', 'vendor'].includes(m) ? m : 'cdn';
  }
  function failIdsFromSearch(search) {
    return (new URLSearchParams(search).get('fail') || '').split(',').map(s => s.trim()).filter(Boolean);
  }
  function buildImportMap(mode, failIds) {
    const imports = {};
    for (const l of LIBS) imports[l.id] = (failIds || []).includes(l.id) ? 'https://invalid.invalid/' + l.id : urlOf(l, mode);
    return { imports };
  }
  function installImportMap() {
    const api = g.ENGINE_LIBS;
    api.mode = modeFromSearch(location.search);
    api.failIds = failIdsFromSearch(location.search);
    // import map はモジュール読み込み開始前に確定させる必要があるため同期で書き出す
    document.write('<script type="importmap">' + JSON.stringify(buildImportMap(api.mode, api.failIds)) + '<\/script>');
  }
  g.ENGINE_LIBS = { HOSTS, LIBS, STYLES, urlOf, localName, modeFromSearch, failIdsFromSearch, buildImportMap, installImportMap, mode: 'cdn', failIds: [] };
})(globalThis);
