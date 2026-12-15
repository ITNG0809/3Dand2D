// ライブラリ読み込み: 失敗検知 → Console表示 → 原因診断 → 案内。
import { Con } from './engine-console.js';
const L = () => globalThis.ENGINE_LIBS;
export const loaded = new Map();
const findLib = spec => L().LIBS.find(l => l.id === spec);

export async function diagnose(spec) {
  const lib = findLib(spec);
  const mode = L().mode;
  if (!lib) return { reason: '未登録のライブラリ指定です (' + spec + ')', guide: ['lib-manifest.js に登録されているか確認してください。'] };
  if (L().failIds && L().failIds.includes(spec)) return { reason: '障害シミュレーション(?fail=)により意図的に失敗させています', url: '', guide: ['これはテストです。URLの ?fail= を外して開き直すと通常に戻ります。'] };
  const url = L().urlOf(lib, mode);
  const g = [];
  let reason;
  if (!navigator.onLine) {
    reason = 'オフラインです';
    g.push('ネットワークに接続してから、ページを再読み込みしてください。');
  } else {
    try {
      const r = await fetch(url, { cache: 'no-store' });
      if (r.status === 404 && mode === 'vendor') { reason = 'vendorファイルが見つかりません (HTTP 404)'; g.push('通常(CDN)モードで開き「ライブラリ同梱ZIPを作成」を押してください。', 'ZIPを展開してできる vendor__*.js を、index.html と同じ場所(ルート直下)へアップロードしてください。'); }
      else if (r.status === 404) { reason = 'CDN上にファイルがありません (HTTP 404)'; g.push('lib-manifest.js のバージョンまたはファイルパスが誤っている可能性があります。'); }
      else if (!r.ok) { reason = 'CDNがエラーを返しました (HTTP ' + r.status + ')'; g.push('時間をおいて再読み込みするか、?libs=mirror で別のCDNを試してください。'); }
      else { reason = 'ファイルは取得できましたが、モジュールとして読み込めませんでした'; g.push('依存ライブラリのバージョン不一致や、同じパッケージの二重読み込みの可能性があります。', 'ブラウザの開発者ツールのConsoleで詳細を確認してください。'); }
    } catch (_) {
      reason = 'CDNに接続できません (通信遮断・広告ブロッカー・学校/会社のネットワーク制限など)';
      g.push('広告ブロッカーやコンテンツブロッカーを一時的に無効にしてください。', 'URLの末尾に ?libs=mirror を付けて、別のCDN (unpkg / esm.sh) で試してください。');
    }
  }
  if (mode !== 'vendor') g.push('恒久対策: ルート直下に vendor__*.js を配置し、?libs=vendor で開くとCDNなしで動作します。');
  g.push('プロジェクトのデータはこの端末(IndexedDB)に残っており、ライブラリの失敗では消えません。');
  return { reason, url, guide: g };
}

export async function loadLib(spec, { timeout = 20000, expectFail = false } = {}) {
  if (loaded.has(spec)) return loaded.get(spec);
  const t0 = performance.now();
  let timer;
  try {
    const mod = await Promise.race([
      import(spec),
      new Promise((_, rej) => { timer = setTimeout(() => rej(new Error(timeout / 1000 + '秒以内に読み込めませんでした')), timeout); }),
    ]);
    loaded.set(spec, mod);
    Con.info('✔ ' + spec + ' 読み込み成功 (' + Math.round(performance.now() - t0) + 'ms)');
    return mod;
  } catch (e) {
    const d = await diagnose(spec);
    (expectFail ? Con.warn : Con.error)((expectFail ? '(想定内の失敗) ' : '') + '✘ ' + spec + ' の読み込みに失敗: ' + d.reason + ' / ' + e.message, { guide: d.guide });
    e.diag = d;
    throw e;
  } finally { clearTimeout(timer); }
}

export function loadStyle(id) {
  const s = L().STYLES.find(x => x.id === id);
  return new Promise((res, rej) => {
    const k = document.createElement('link');
    k.rel = 'stylesheet';
    k.href = L().urlOf(s, L().mode);
    k.onload = () => { Con.info('✔ ' + id + ' 読み込み成功'); res(); };
    k.onerror = () => {
      Con.error('✘ ' + id + ' の読み込みに失敗', { guide: ['CDNに接続できない可能性があります。?libs=mirror または ?libs=vendor を試してください。'] });
      rej(new Error(id + ' の読み込みに失敗'));
    };
    document.head.append(k);
  });
}
