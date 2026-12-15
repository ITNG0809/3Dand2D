import { Con, mountConsole } from './engine-console.js';
import { CHECKS } from './p0-checks.js';
import { buildLibsZip } from './lib-bundler.js';

const $ = s => document.querySelector(s);
const L = globalThis.ENGINE_LIBS;
const MODE = { cdn: 'CDN (jsDelivr)', mirror: 'ミラー (unpkg / esm.sh)', vendor: 'vendor__*.js (ローカル)' };
$('#mode').textContent = '読み込み方式: ' + MODE[L.mode] + (L.failIds.length ? ' / 障害シミュレーション: ' + L.failIds.join(', ') : '');
mountConsole($('#console'));
Con.info('P0 技術検証を開始 (方式: ' + L.mode + ')');

const rows = new Map();
for (const c of CHECKS) {
  const sec = document.createElement('section');
  sec.className = 'check';
  sec.innerHTML = '<div class="head"><span class="st">待機</span><strong></strong></div><div class="detail"></div><div class="box"></div>';
  sec.querySelector('strong').textContent = c.title;
  $('#checks').append(sec);
  rows.set(c.id, { st: sec.querySelector('.st'), detail: sec.querySelector('.detail'), box: sec.querySelector('.box') });
}
const setSt = (r, cls, text) => { r.st.className = 'st ' + cls; r.st.textContent = text; };

async function runOne(c) {
  const r = rows.get(c.id);
  setSt(r, 'run', '実行中'); r.detail.textContent = ''; r.box.replaceChildren();
  try {
    const d = await c.run(r.box);
    setSt(r, 'ok', '成功'); r.detail.textContent = d; Con.info('✔ ' + c.title + ': ' + d);
    return true;
  } catch (e) {
    setSt(r, 'ng', '失敗'); r.detail.textContent = e.message; Con.error('✘ ' + c.title + ': ' + e.message);
    return false;
  }
}
async function runAll() {
  let ng = 0;
  for (const c of CHECKS) if (!(await runOne(c))) ng++;
  const b = $('#banner');
  b.style.display = ng ? 'block' : 'none';
  b.textContent = ng ? ng + '件の項目が失敗しました。下のConsoleに原因と対処が表示されています。ライブラリの読み込みに失敗した場合、再試行にはページの再読み込みが必要です。' : '';
  Con.info(ng ? '検証完了: ' + ng + '件失敗 / ' + (CHECKS.length - ng) + '件成功' : '検証完了: 全' + CHECKS.length + '項目 成功');
}
$('#btn-run').onclick = () => location.reload();
$('#btn-zip').onclick = async () => {
  const btn = $('#btn-zip'); btn.disabled = true;
  Con.info('ライブラリ同梱ZIPを作成中(数MBを取得します)…');
  try {
    const r = await buildLibsZip({
      onWarn: m => Con.warn(m),
      onProgress: (i, n) => { btn.textContent = 'ZIP作成中 ' + i + '/' + n; },
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([r.zip], { type: 'application/zip' }));
    a.download = 'engine-libs-vendor.zip'; a.click();
    Con.info('✔ ZIP作成完了: ' + r.files.size + 'ファイル / ' + (r.zip.length / 1048576).toFixed(1) + 'MB(SRIハッシュは vendor-SRI.json)' + (r.skipped.length ? ' / スキップした任意依存 ' + r.skipped.length + '件' : ''));
  } catch (e) {
    Con.error('✘ ZIP作成に失敗: ' + e.message, { guide: ['CDNに接続できる状態で再実行してください。', '失敗したURLは上のメッセージに表示されています。'] });
  } finally { btn.disabled = false; btn.textContent = 'ライブラリ同梱ZIPを作成(書き出し検証)'; }
};
runAll();
