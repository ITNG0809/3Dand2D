# 2D・3D統合型ブラウザゲームエンジン(フォルダなし・全ファイルをルート直下に配置)

現在: **P2(プロジェクト・アセット・保存基盤 + ゲーム実行の最小版)** — P0(技術検証)・P1(エディターシェル)完了済み。

## 公開・起動
このZIPの中身(フォルダなし)をリポジトリのルートへアップロードし、GitHub Pages を有効にします。
`https://<ユーザー名>.github.io/<リポジトリ名>/` を開くとエディターが起動します(`index.html`)。
ローカル: `python3 -m http.server 8000` → `http://localhost:8000/`(`file://` では動きません)。

## ページ
| ファイル | 内容 |
|---|---|
| `index.html` | エディター本体 |
| `p0-check.html` | ライブラリ検証・同梱ZIP作成(`?libs=cdn\|mirror\|vendor` / `?fail=three`) |
| `dock-demo.html` | ドッキングUI単体デモ |

## P2の機能
- **プロジェクト**: 複数プロジェクトをブラウザ内(IndexedDB)に保存。自動保存(編集の1.2秒後)・Ctrl/⌘+S で手動保存。ファイル > 新規 / 開く / 名前変更。
- **シーン/ルーム**: 3Dシーン・2Dルームを複数作成(「＋シーン」「＋ルーム」)。3D/2Dモードごとにアクティブなものを記憶。追加はUndo可能。
- **アセット**: 画像・音声・3Dモデル(glb/gltf)・フォント・JSON等をインポート(「＋インポート」またはドラッグ&ドロップ)。画像/音声/テキストはプレビュー可能。保存容量の使用量を表示。
- **バックアップ**: 一定間隔で直前の状態を自動バックアップ(ファイル > 1つ前の保存状態に戻す)。ZIPで書き出し/読み込み(フラット構成: `project.json` と `asset__ID__名前`)。
- **保護**: ライブラリ(CDN)が読めなくても、保存・読み込みは影響を受けません(保存層は外部ライブラリに依存しない)。保存失敗時は編集内容を画面に残し、Consoleに対処を表示。
- **ゲーム実行(最小版)**: ▶再生で隔離iframe内のランタイムが起動。固定タイムステップのループ・⏸一時停止・⏭コマ送り・ログ転送・アセット受け渡しの確認用。**3D/2Dの本描画とスクリプトは後続Phase**。再生中の編集は反映されません(開始時点のスナップショットを実行)。

## 構成(すべてルート直下)
- 共通基盤: `engine-events.js` / `engine-history.js` / `engine-selection.js` / `engine-i18n.js` / `engine-actions.js` / `engine-console.js` / `safe-storage.js`
- プロジェクト: `engine-project.js`(形式・移行・修復) / `project-store.js`(IndexedDB) / `project-zip.js` / `asset-import.js`
- エディター: `editor-shell.js` / `editor-panels.js` / `editor-doc.js` / `editor-dialogs.js` / `editor-player.js` / `editor.css`
- ランタイム: `player-runtime.js`(隔離iframe内で動く単独スクリプト)
- ドッキング: `dock-layout.js` / `dock-ui.js`
- ライブラリ管理: `lib-manifest.js` / `lib-loader.js` / `lib-bundler.js`(P3以降で three 等を使用。ZIP入出力の fflate は今すでに使用)
- テスト: `*.test.mjs`(`npm test` または各ファイルを `node` で実行。ブラウザ不要)

## 保存データの形式
`project.json` の `format` で版を管理。形式を変更するときは `engine-project.js` の `FORMAT` を上げ、`MIGRATIONS` に変換関数を追加すれば、古いプロジェクトを自動で新形式へ移行します。壊れたデータは読み込み時に可能な範囲で修復します。

## ライブラリ(CDN・バージョン固定)
three 0.170.0 / rapier2d・3d-compat 0.14.0 / pixi.js 8.6.6 / preact 10.25.4 / @preact/signals 1.3.1 / htm 3.1.1 / fflate 0.8.2 / codemirror 6.0.1(esm.sh)。
URLとバージョンは `lib-manifest.js` のみで管理。
