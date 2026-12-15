// 書き出し用: 使用ライブラリを(依存モジュールごと)取得し、ZIP直下にフラットな vendor__*.js として再配置する。
// JS内の相対/絶対パスのimportは './vendor__...' に書き換える。bareなimport(three等)は importmap で解決する。
const SPEC_RE = /\b(from|import)(\s*\(?\s*)(["'])([^"'\n]+)\3/g;

export const localPath = url => globalThis.ENGINE_LIBS.localName(url);
export function rewriteModule(src, fromUrl, onDep) {
  return src.replace(SPEC_RE, (m, kw, sp, q, spec) => {
    if (!/^(\.{0,2}\/|https?:\/\/)/.test(spec)) return m; // bare指定は importmap に任せる
    return kw + sp + q + './' + onDep(new URL(spec, fromUrl).href) + q;
  });
}
async function sri(buf) {
  const d = await crypto.subtle.digest('SHA-384', buf);
  return 'sha384-' + btoa(String.fromCharCode(...new Uint8Array(d)));
}

export async function collectLibraries({ ids, mode, styles = true, onProgress = () => {} } = {}) {
  const L = globalThis.ENGINE_LIBS;
  mode = mode && mode !== 'vendor' ? mode : 'cdn'; // 取得元はCDNのみ
  const files = new Map(), hashes = {}, importMap = {}, queue = [], seen = new Set();
  const enqueue = u => { if (!seen.has(u)) { seen.add(u); queue.push(u); } return localPath(u); };
  for (const lib of L.LIBS) {
    if (ids && !ids.includes(lib.id)) continue;
    importMap[lib.id] = './' + enqueue(L.urlOf(lib, mode));
  }
  if (styles) for (const s of L.STYLES) enqueue(L.urlOf(s, mode));
  let n = 0;
  while (queue.length) {
    const url = queue.shift();
    const res = await fetch(url);
    if (!res.ok) throw new Error(url + ' を取得できません (HTTP ' + res.status + ')');
    const buf = new Uint8Array(await res.arrayBuffer());
    hashes[url] = await sri(buf);
    let out = buf;
    if (/javascript/.test(res.headers.get('content-type') || '')) {
      out = new TextEncoder().encode(rewriteModule(new TextDecoder().decode(buf), url, enqueue));
    }
    files.set(localPath(url), out);
    onProgress(++n, n + queue.length, url);
  }
  return { files, importMap, hashes };
}

export async function buildLibsZip(opts) {
  const { zipSync, strToU8 } = await import('fflate');
  const r = await collectLibraries(opts);
  const data = {};
  for (const [p, b] of r.files) data[p] = b;
  data['vendor-importmap.json'] = strToU8(JSON.stringify({ imports: r.importMap }, null, 2));
  data['vendor-SRI.json'] = strToU8(JSON.stringify(r.hashes, null, 2));
  return { zip: zipSync(data), ...r };
}
