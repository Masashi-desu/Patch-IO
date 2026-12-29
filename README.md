# Patch-I/O

[紹介サイト](https://masashi-desu.github.io/Patch-IO/) · [使い方ガイド](https://masashi-desu.github.io/Patch-IO/guide/index.html) · [GitHub Releases](https://github.com/Masashi-desu/Patch-IO/releases)

Mac のマイク、アプリの再生音、システムオーディオをまとめ、配信アプリやヘッドフォンへ別々に送れるデスクトップミキサーです。接続と音量をパッチとして保存できます。正式名称は **Patch-I/O**、ファイル名は **Patch-IO**、コマンド名は **patch-io** です。

![マイクとシステムオーディオを BlackHole とモニターに接続した初期画面の例](docs/images/default.png)

## Mac で始める

1. [入手方法と対応環境](https://masashi-desu.github.io/Patch-IO/download.html)を確認します。初回リリースまでは[ソースからビルド](#ソースからビルド)して `build-macos/Patch-IO.app` を開きます。リリース版は GitHub Releases の Assets から `Patch-IO-macOS.zip` を入手して展開します。現在の開発版はアドホック署名で、Developer ID 署名と公証は行っていません。
2. **サウンドチェック** を選んで **開始** を押します。初期状態ではテスト音 → Main Mix → レベルチェックの順に、実機の入力も出力も使わずに処理します。左右が約 −26 dBFS になれば動作しています。**停止** を押してから次へ進みます。
3. **メインミックス** または **ボイスチャット** を選びます。最初の構成は起動時に見つかった機器で決まります。機器名、出力先、ミュートを確認してください。初期の物理モニターはミュート、アプリの起動時は常に停止です。
4. 各列の **＋** でノードを追加し、左右の端子をドラッグするか、順にクリックしてつなぎます。**接続一覧** で LR を選ぶと左右一括で接続できます。ケーブルをクリックすると解除メニューが開きます。
5. **開始** で音声を流します。Mac では選択した入力に応じてマイクやシステムオーディオ録音の許可が必要です。許可を求められたら内容を確認してください。変更する場合は「システム設定」→「プライバシーとセキュリティ」を開きます。

### 会議や配信アプリへ渡す

Mac に [BlackHole](https://github.com/ExistentialAudio/BlackHole) などの仮想オーディオデバイスがある場合は、Patch-I/O の **出力** と、受け取るアプリの **マイク / 入力** に同じ機器を指定します。初回に BlackHole 2ch が見つかると、メインミックスとボイスチャットの出力候補として使います。見つからない場合は内部メーターを使います。独自ドライバーのインストールや OS の既定入出力の変更は行いません。

- 会議相手の声を送り返さないため、まず「ボイスチャット」を使い、共有したいアプリだけを入力に追加します。アプリが一覧に出ない場合は音を再生してから機器を再検索します。
- システム全体と個別アプリを両方入れた場合、開始時に個別指定したプロセスをシステム側から除きます。アプリを再起動して音が出なくなった場合は Patch-I/O で停止、再開します。
- 「…」→「ノード設定」でゲイン、バランス、使用チャンネルを設定します。Mac のアプリ・システム入力には「取り込み中は元の再生音を止める」があります。既定では元の音も再生します。二重再生を避けたいときは出力を確認してからこの項目を有効にします。
- 自分で聴く場合はヘッドフォンを別の出力ノードに指定し、小さい音量からミュートを解除します。マイクの音をスピーカーに返すとハウリングが起こる場合があります。
- ミュートは音量をゼロにします。動作中の機器は開いたままです。取り込み自体を終えるには **停止** を使います。パッチ切り替え、ノード追加・削除、デバイス、チャンネルペア、元の再生音の設定変更でも停止します。

## デザインと自動操作

「デザイン」で全体のテーマを変えたり、1 台のノードだけに機材風のパネルを設定したりできます。スクリプトや外部読み込みを含まない HTML 断片と CSS が使えます。アナログ指針は実際に流れる音のピーク値に連動します。

![テスト音を内部メーターに送り、バスだけにアナログスキンを適用](docs/images/analog.png)

- [スキンの作り方と CSS 変数](docs/skins.md)
- [CLI と MCP の接続、配線、メーター取得](docs/agents.md)
- [設計、オーディオ処理、保存方式](docs/architecture.md)
- [検証方法と確認範囲](docs/testing.md)

「エージェント連携」で現在の実行パス入りの Codex 用 TOML または汎用 JSON をコピーできます。登録したエージェントは音声の開始、停止や出力先の変更もできるため、信頼できるクライアントで利用します。既存のエージェント設定は自動変更しません。

## 対応環境

| 対象 | OS の描画機能 | オーディオ | 実行ファイル |
| --- | --- | --- | --- |
| macOS 14.2 以降、Apple Silicon / Intel | AppKit + WKWebView | Core Audio、AUHAL、アプリ別 / システムの Process Tap、マルチチャンネル機器のペア選択 | `Patch-IO.app`、内蔵の `Contents/Helpers/patch-io` |
| Windows x64 | WebView2 Runtime | WASAPI のステレオ入出力、再生デバイスごとのループバック | `Patch-IO.exe`、`bin/patch-io.exe` |
| Linux x64 / ARM64 | GTK 3 + WebKitGTK 4.1 | PulseAudio または ALSA のステレオ入出力、PulseAudio のモニター入力 | `bin/Patch-IO`、`bin/patch-io` |

Windows と Linux は miniaudio を通じて OS の音声 API を使用します。アプリ単位の取り込みと元音の停止は Mac 版の機能です。音声と設定は端末ごとに管理します。自動同期やネットワーク越しの音声転送はありません。

**配布ファイルを使う場合**　Windows では ZIP 全体を展開し、`bin` フォルダーを残して `Patch-IO.exe` を起動します。Linux 版は Ubuntu 24.04 向けです。`uname -m` が `x86_64` なら x64、`aarch64` なら ARM64 を選び、大文字小文字を区別するファイルシステム上で展開します。GTK 3 と WebKitGTK 4.1 が必要です。実行例は `./Patch-IO/bin/Patch-IO` です。

## ソースからビルド

C++20、CMake 3.24 以降とプラットフォームの開発環境を使います。初回は固定バージョンの依存ライブラリをダウンロードし SHA-256 を照合します。実行時は Electron、Node.js、Web サーバーを必要としません。

[GitHub のリポジトリ](https://github.com/Masashi-desu/Patch-IO) からソースを取得し、プロジェクトのルートでお使いの OS の手順を実行します。

```sh
git clone https://github.com/Masashi-desu/Patch-IO.git
cd Patch-IO
```

**macOS** では macOS 14.2 以降の SDK と Apple Clang が必要です。CMake が見つからない場合は Python 3 の仮想環境を `.tools/venv` に作ってビルドツールを入れます。

```sh
./scripts/package-mac.sh
open build-macos/Patch-IO.app
```

このスクリプトは Universal バイナリをビルドし、テスト、署名の検査、`dist/Patch-IO-macOS.zip` の作成まで行います。手元の CPU だけで開発する場合は `./scripts/build.sh` を使います。出力は `build/` です。

**Linux** では Debian / Ubuntu 系なら `build-essential cmake pkg-config libgtk-3-dev libwebkit2gtk-4.1-dev python3` を用意します。動作時は PulseAudio 互換サーバーまたは ALSA が必要です。

```sh
./scripts/build.sh
cmake --install build --prefix "$PWD/stage"
./stage/bin/Patch-IO
```

**Windows** では Visual Studio の C++ デスクトップ開発環境、CMake、WebView2 Runtime を用意し、PowerShell で次を実行します。

```powershell
cmake -S . -B build -A x64
cmake --build build --config Release --parallel
ctest --test-dir build -C Release --output-on-failure
cmake --install build --config Release --prefix stage
.\stage\Patch-IO.exe
```

GUI が不要な場合は CMake の構成時に `-DPATCH_GUI=OFF` を指定します。Python 3 が利用可能な環境では CLI と MCP の統合テストも実行されます。サードパーティーのライセンスは `licenses/` にあります。

## 紹介サイトと使い方ガイド

紹介ページには無音のミキサーデモとスキンの比較があり、ガイドでは画面の配色を試して CSS をコピーできます。ローカルで生成したサイトの入口は `build-pages/index.html` です。

`main` に push すると GitHub Actions がサイトを生成してテストし、公開中のファイルと差分がある場合だけ GitHub Pages にデプロイします。生成方法、公開設定、GitHub Releases との連携は [紹介サイトの README](https://github.com/Masashi-desu/Patch-IO/blob/main/website/README.md) にあります。
