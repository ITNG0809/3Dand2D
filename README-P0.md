# P0 技術検証(フォルダなし・全ファイルをルート直下に配置)

## GitHubへの置き方
このZIPの中身(フォルダなし)を、そのままリポジトリのルートへアップロードしてください。
GitHub Pages を有効にし、`https://<ユーザー名>.github.io/<リポジトリ名>/` を開きます。
ローカルで試す場合は `python3 -m http.server 8000` → `http://localhost:8000/`(`file://` では動きません)。

## 読み込み方式(URL末尾のパラメータ)
| 指定 | 内容 |
|---|---|
| (なし) / `?libs=cdn` | jsDelivr(既定・バージョン固定) |
| `?libs=mirror` | 別CDN(unpkg / esm.sh) |
| `?libs=vendor` | ルート直下の `vendor__*.js` から読み込み(CDN不要) |
| `?fail=three` | 指定ライブラリを意図的に失敗させる(失敗検知・案内の確認用) |

## vendor方式の使い方
ページの「ライブラリ同梱ZIPを作成」を押すと、必要ライブラリが `vendor__*.js`(フォルダなし)としてZIPに入ります。
その中身をリポジトリのルートへ置けば `?libs=vendor` で動きます。

## ファイル一覧(すべてルート直下)
- `index.html` 検証ページ / `p0-main.js` 実行UI / `p0-checks.js` 検証項目
- `lib-manifest.js` URL・バージョンの唯一の定義(変更はここだけ)
- `lib-loader.js` 読み込み失敗の検知・診断・案内
- `engine-console.js` Console / `safe-storage.js` 外部ライブラリ非依存の保存層
- `lib-bundler.js` 書き出し用ライブラリ同梱
- `dock-layout.js`(レイアウト操作の純粋ロジック) / `dock-ui.js`(タッチ対応ドッキングUI) / `dock-demo.html`(タブレット確認用デモ)
- `p0-logic.test.mjs` / `dock-layout.test.mjs` ネットワーク不要のテスト(`node` で実行)
- `package.json`

## 確認していただきたいこと
全項目を実行し、各行の「成功/失敗」と、失敗があればConsoleの赤い行を共有してください。タブレットでは `dock-demo.html` のタブ移動と、CodeMirror の日本語入力を手動確認してください。
