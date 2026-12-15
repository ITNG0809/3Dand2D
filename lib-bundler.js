// 書き出し用: 使用ライブラリを(依存モジュールごと)取得し、ZIP直下にフラットな vendor__*.js として再配置する。
// JS内の相対/絶対パスのimportは './vendor__...' に書き換える。bareなimport(three等)は importmap で解決する。
const SPEC_RE = /\b(from|import)(\s*\(?\s*)(["'])([^"'\n]+)\3/g;
const ALLOWED_HOSTS = ['cdn.jsdelivr.net', 'esm.sh', 'unpkg.com']; // これ以外のURL(コメント内の文字列など)は追跡しない

export const localPath = url => globalThis.ENGINE_LIBS.localName(url);
export function rewriteModule(src, fromUrl, onDep) {
  return src.replace(SPEC_RE, (m, kw, sp, q, spec) => {
    if (!/^(\.{0,2}\/|https?:\/\/)/.test(spec)) return m; // bare指定は importmap に任せる
    let abs;
    try { abs = new URL(spec, fromUrl); } catch (_) { return m; }
    if (!ALLOWED_HOSTS.includes(abs.host)) return m;
    return kw + sp + q + './' + onDep(abs.href) + q;
  });
}
async function sri(buf) {
  const d = await crypto.subtle.digest('SHA-384', buf);
  return 'sha384-' + btoa(String.fromCharCode(...new Uint8Array(d)));
}

// 登録ライブラリ(required)の取得失敗は中断、追跡で見つけた依存(任意)の失敗は警告してスキップする。
export async function collectLibraries({ ids, mode, styles = true, onProgress = () => {}, onWarn = () => {} } = {}) {
  const L = globalThis.ENGINE_LIBS;
  mode = mode && mode !== 'vendor' ? mode : 'cdn'; // 取得元はCDNのみ
  const files = new Map(), hashes = {}, importMap = {}, queue = [], seen = new Set(), skipped = [];
  const enqueue = (u, required = false) => { if (!seen.has(u)) { seen.add(u); queue.push({ url: u, required }); } return localPath(u); };
  for (const lib of L.LIBS) {
    if (ids && !ids.includes(lib.id)) continue;
    importMap[lib.id] = './' + enqueue(L.urlOf(lib, mode), true);
  }
  if (styles) for (const s of L.STYLES) enqueue(L.urlOf(s, mode), true);
  let n = 0;
  while (queue.length) {
    const { url, required } = queue.shift();
    let res = null, err = '';
    try { res = await fetch(url); if (!res.ok) err = 'HTTP ' + res.status; } catch (e) { err = '接続できません(' + e.message + ')'; }
    if (err) {
      const msg = url + ' を取得できません: ' + err;
      if (required) throw new Error(msg);
      skipped.push(url); onWarn(msg + ' → 任意の依存のためスキップしました');
      continue;
    }
    const buf = new Uint8Array(await res.arrayBuffer());
    hashes[url] = await sri(buf);
    let out = buf;
    if (/javascript/.test(res.headers.get('content-type') || '')) {
      out = new TextEncoder().encode(rewriteModule(new TextDecoder().decode(buf), url, u => enqueue(u)));
    }
    files.set(localPath(url), out);
    onProgress(++n, n + queue.length, url);
  }
  return { files, importMap, hashes, skipped };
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
