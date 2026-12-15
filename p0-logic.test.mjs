// ネットワーク不要のロジック検査: node tests/p0-logic.test.mjs
import vm from 'node:vm';
import fs from 'node:fs';
import assert from 'node:assert/strict';

const ctx = vm.createContext({ URLSearchParams, URL });
vm.runInContext(fs.readFileSync(new URL('./lib-manifest.js', import.meta.url), 'utf8'), ctx);
const L = ctx.ENGINE_LIBS;
globalThis.ENGINE_LIBS = L;
const { localPath, rewriteModule } = await import('./lib-bundler.js');
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('全ライブラリのバージョンが完全固定(x.y.z)', () => {
  for (const l of [...L.LIBS, ...L.STYLES]) assert.match(l.ver, /^\d+\.\d+\.\d+$/, l.id);
});
t('同一パッケージのバージョンが一致', () => {
  const m = {}; for (const l of [...L.LIBS, ...L.STYLES]) { assert.equal(m[l.pkg] ??= l.ver, l.ver, l.pkg); }
});
t('CDN URL', () => assert.equal(L.urlOf(L.LIBS[0], 'cdn'), 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'));
t('mirror / esm / vendor URL', () => {
  assert.equal(L.urlOf(L.LIBS[0], 'mirror'), 'https://unpkg.com/three@0.170.0/build/three.module.js');
  const cm = L.LIBS.find(l => l.id === 'codemirror');
  assert.equal(L.urlOf(cm, 'cdn'), 'https://esm.sh/codemirror@6.0.1');
  assert.equal(L.urlOf(cm, 'mirror'), 'https://cdn.jsdelivr.net/npm/codemirror@6.0.1/+esm');
  const dv = L.LIBS.find(l => l.id === 'dockview-core');
  assert.equal(L.urlOf(dv, 'cdn'), 'https://cdn.jsdelivr.net/npm/dockview-core@1.17.0/+esm');
  assert.equal(L.urlOf(dv, 'mirror'), 'https://esm.sh/dockview-core@1.17.0');
  assert.equal(L.urlOf(L.LIBS[0], 'vendor'), './vendor__cdn.jsdelivr.net__npm__three@0.170.0__build__three.module.js');
});
t('importmap: vendor切替・障害シミュレーション', () => {
  const v = L.buildImportMap('vendor').imports;
  assert.ok(Object.values(v).every(u => u.startsWith('./vendor__')));
  assert.match(L.buildImportMap('cdn', ['three']).imports['three'], /^https:\/\/invalid\.invalid\//);
  assert.equal(L.modeFromSearch('?libs=vendor'), 'vendor');
  assert.equal(L.modeFromSearch('?libs=xxx'), 'cdn');
  assert.equal(JSON.stringify(L.failIdsFromSearch('?fail=a, b')), '["a","b"]');
});
t('localPath: フォルダを含まない平坦なファイル名', () => {
  assert.equal(localPath('https://cdn.jsdelivr.net/npm/x@1.0.0/+esm'), 'vendor__cdn.jsdelivr.net__npm__x@1.0.0___esm.js');
  assert.equal(localPath('https://esm.sh/dockview-core@1.17.0'), 'vendor__esm.sh__dockview-core@1.17.0.js');
  for (const l of L.LIBS) assert.ok(!localPath(L.urlOf(l, 'cdn')).includes('/'), l.id);
});
t('rewriteModule: 相対/絶対パスは平坦名へ書換え、bareは維持', () => {
  const from = 'https://cdn.jsdelivr.net/npm/pkg@1.0.0/dist/a.js', deps = [];
  const src = `import {a} from "./b.js"; export * from '../c.js'; import 'three'; const x = import("/npm/x@1/+esm");`;
  const out = rewriteModule(src, from, u => { deps.push(u); return localPath(u); });
  assert.ok(out.includes('"./vendor__cdn.jsdelivr.net__npm__pkg@1.0.0__dist__b.js"'), out);
  assert.ok(out.includes("'./vendor__cdn.jsdelivr.net__npm__pkg@1.0.0__c.js'") && out.includes("import 'three'"), out);
  assert.ok(out.includes('"./vendor__cdn.jsdelivr.net__npm__x@1___esm.js"'), out);
  assert.equal(deps.length, 3);
  const foreign = rewriteModule('import "https://example.com/x.js"; // from "https://docs.org/a"', from, () => { throw new Error('追跡してはいけない'); });
  assert.ok(foreign.includes('https://example.com/x.js'));
});
console.log(n + ' tests passed');
