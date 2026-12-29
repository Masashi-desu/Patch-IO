# Patch-I/O の紹介サイト

[Patch-I/O の紹介サイト](https://masashi-desu.github.io/Patch-IO/) は、紹介、OS 別の入手方法、使い方ガイド 8 本を掲載しています。HTML、CSS、JavaScript、画像、サンプルはすべて同じサイトから読み込みます。アプリの配布先は [GitHub Releases](https://github.com/Masashi-desu/Patch-IO/releases) です。

## 生成済みのサイトを開く

- この作業フォルダーでは `build-pages/index.html` をブラウザで開きます。
- 紹介とガイドをオフラインで開く場合は `output/Patch-IO-guide-only.zip` を展開して `index.html` を開きます。`output/Patch-IO-pages.zip` は手元のアプリを同梱したローカル確認用です。
- スキンガイドの入口は `guide/customize.html`、配色プレビューへの直通リンクは `guide/customize.html#palette` です。
- トップのミキサーは無音で操作できます。各ボタンで接続を切り替え、ノブでゲインを調整します。「MAIN MIX」を押すとメーターを一時停止・再開できます。ブラウザから音声機器やアプリ本体へは接続しません。
- スキンの比較はクリック、タップ、左右の矢印キーに対応します。画面を選ぶと拡大できます。
- サイトの配色は手動で選ぶまではシステム設定に従います。フッターの太陽でライト、月でダークに切り替えられます。選択はブラウザの保存領域が使える場合に記憶します。アプリのスキンやガイドの配色サンプルには影響しません。
- メニューや目次のリンクを選ぶと、該当箇所までスクロールします。途中でホイールやタッチ操作をすると停止します。配色のフェードやアンカー移動などのアニメーションは、端末の「視差効果を減らす」などの設定に従います。

## main から GitHub Pages に自動公開する

[GitHub Pages ワークフロー](../.github/workflows/pages.yml) は `main` への push ごとに Node.js 24 で `npm ci`、サイト生成、テストを実行します。公開対象は紹介、入手方法、ガイド、画像、サンプルです。ローカルにある `dist/` のアプリ配布物やソース ZIP はアップロードしません。

1. 初回のみ、リポジトリの **Settings → Pages → Build and deployment → Source** で **GitHub Actions** を選択します。環境 `github-pages` のデプロイを制限する場合は `main` を許可します。
2. `main` に push します。設定直後や障害からの復旧時には **Actions → GitHub Pages → Run workflow** から `main` を選んでも同じ処理を実行できます。
3. 実行結果の `build` でテストと比較結果を確認します。`deploy` がスキップされた場合は公開内容に変更がないか、より新しい `main` が存在します。公開後は `github-pages` 環境の URL からサイトを開けます。

### デプロイの判定

`build-pages/` 内の相対パスと各ファイルの内容から SHA-256 を計算し、公開サイトの `site-sha256.txt` と比較します。比較には更新日時やコミット ID を含めません。`docs/`、`examples/`、`ui/node.css`、`README.md` のビルド手順、`CMakeLists.txt` の版番号なども、生成物に反映された場合に公開されます。アプリだけの修正で出力が変わらなければアップロードも行いません。

初回など比較ファイルが 404 の場合と、ハッシュが異なる場合だけデプロイします。通信エラーや不正な値の場合は処理を中止します。複数の実行は直列に処理し、公開後にハッシュを再取得して照合します。失敗した場合はテストや公開設定を確認し、`main` から再実行してください。

### GitHub Releases と連携する

`npm --prefix website run build:pages` はビルド時に [最新の正式リリース](https://docs.github.com/en/rest/releases/releases#get-the-latest-release) の情報だけを取得します。下書き、プレリリース、対応ファイルがない場合はリリース一覧とビルド手順を案内します。ファイルがある OS では [最新版のリリースページ](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) と Assets で選ぶファイル名を表示します。配布バイナリは Pages にコピーしません。

今後リリース用の CI を追加する際は、下記の配布ファイル名で Assets のアップロードと正式公開を終えてから、`actions: write` 権限と `GH_TOKEN` を持つステップで次のコマンドを実行します。これにより、リリースが `GITHUB_TOKEN` で作られた場合も `main` のサイトが更新されます。[GitHub Actions のワークフロー起動条件](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow)も参照してください。

```sh
gh workflow run pages.yml --repo Masashi-desu/Patch-IO --ref main
```

手動でリリースした場合も同じコマンドで反映できます。次回の `main` への push でも最新情報を確認します。サイト側のワークフローはリリースやタグを作成しません。

## 別のリポジトリに ZIP から手動公開する場合

自動公開を使うリポジトリでは以下の手順は不要です。生成済みの ZIP を使う場合、サイト公開用のリポジトリに Node.js や Python は必要ありません。

1. 公開に使うブランチを選びます。アプリのソースと同じリポジトリを使う場合は、公開物だけを置く `gh-pages` ブランチを推奨します。サイト専用の空リポジトリなら `main` も使えます。
2. `output/Patch-IO-guide-only.zip` を展開し、**展開した中身** をそのブランチのルートに置いてコミット、プッシュします。`build:pages` で生成した `build-pages/` の中身をそのまま使うこともできます。隠しファイル `.nojekyll` も含めます。公開するのは次の内容です。

```text
.nojekyll
index.html
download.html
assets/
images/
examples/
guide/
```

3. GitHub のリポジトリで **Settings → Pages → Build and deployment** を開きます。**Source** を **Deploy from a branch**、ブランチを手順 1 で選んだもの、フォルダーを **/(root)** にして **Save** を押します。[GitHub 公式の公開元設定ガイド](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)も参照してください。
4. GitHub Pages に表示された URL を開きます。「使い方を見る」から「見た目を変える」に進めること、`--level` の検索で HTML・CSS リファレンスに移動できること、入手方法から GitHub Releases を開けることを確認します。

アプリのソースツリー直下の `docs/` は、アプリに同梱する Markdown と画像の保管場所です。公開先には生成済みサイトを選んでください。ZIP をそのままリポジトリに置いたり、`build-pages` を親フォルダーごと置いたりすると、公開元の直下に `index.html` が来ません。

## サイトを再生成する

アプリのソースツリー直下で実行します。Node.js 22 以降と npm を使用します。配布物を含める場合や ZIP 化する場合は Python 3.9 以降の `python3` も使用します。

```sh
npm --prefix website ci
npm --prefix website run build:pages
npm --prefix website test
```

既存の `build-pages/` は生成のたびに置き換わります。編集は `website/` 内で行います。生成先と `dist/`、`node_modules/` はアプリの Git 管理対象外です。

### オフラインで初回リリース前の状態を確認する

```sh
npm --prefix website run bundle:guide
```

`npm --prefix website run build` と `bundle:guide` はネットワークを使わずに初回リリース前の状態を生成します。`bundle:guide` はテストと ZIP の検査も行います。出力先は `output/Patch-IO-guide-only.zip` です。`build-pages/` は最後に生成した版になります。

### 配布ファイルを含むローカル版

`npm --prefix website run bundle` はローカルの 4 パッケージの検証、HTML の生成、サイトのテスト、ZIP の作成と再読み込み検査を順番に行います。ファイルが欠けている場合や検証に失敗した場合は停止します。Mac 版は Developer ID 未署名・未公証で、Windows x64、Intel Mac など一部の実機検証は未実施です。確認範囲は `guide/testing.html` に掲載しています。

### 配布ファイル

`dist/SHA256SUMS.txt` と照合する対象は次の 4 ファイルです。

- `Patch-IO-macOS.zip`
- `Patch-IO-Windows-x64.zip`
- `Patch-IO-Linux-x64.tar.gz`
- `Patch-IO-Linux-arm64.tar.gz`

Mac と Windows の ZIP はバイト単位で同一のコピーです。Linux の tar.gz はローカルの所有者名を含めないよう再梱包し、パス・種類・パーミッション・サイズ・ファイル内容を照合します。Linux のアーカイブ自体の SHA-256 は元の値と変わるため、公開用の `downloads/SHA256SUMS.txt` は再計算します。`dist/` の原本とアプリのソース ZIP は変更しません。ソース ZIP は公開物に含めていません。

### ローカルで確認する

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory build-pages
```

ブラウザで [ローカルの紹介ページ](http://127.0.0.1:8000/) を開きます。サーバーは Ctrl+C で終了します。サイトをそのままファイルで開いた場合など、ブラウザがクリップボード操作を許可していないときは、コピーボタンがコードを選択します。

## 更新箇所

| 変更したい内容 | 編集するファイル |
| --- | --- |
| アプリ名・バージョン | 表示名は Patch-I/O、パスは Patch-IO。版番号はルートの `CMakeLists.txt` から取得 |
| 紹介、主な機能、FAQ | `website/templates/home.mjs` |
| 操作デモの図と動き | `website/templates/mixer.mjs`、`website/assets/demo.js` |
| アプリ画面 | `docs/images/` と `website/images/` |
| 入手方法、対応環境 | `website/templates/download.mjs` |
| GitHub Releases のファイル名と判定 | `website/releases.mjs` |
| 初回起動、配線、見た目 | `website/content/*.md` |
| スキン仕様、CLI・MCP、設計、テスト | アプリと共有する `docs/*.md` |
| ソースからビルド | ルート `README.md` の同名の節 |
| 共通メニュー・ガイド一覧 | `website/templates/common.mjs` |
| 表示テーマ・ページ遷移 | `website/assets/appearance.js`、`website/assets/site.css`、`website/assets/docs.css` |
| 画面スタイルと検索 | `website/assets/` |
| 配色プレビュー | `website/templates/palette.mjs`、`website/assets/site.js`、アプリの `ui/node.css` |

検索用データもガイドから同時に作成します。新しいページや画像、作例を追加した場合は `website/build.mjs` のコピー対象とガイド一覧も更新します。
