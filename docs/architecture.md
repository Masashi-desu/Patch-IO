# Patch-I/O のアーキテクチャ

## 設計判断

共通の制御とミキサーを C++20、Mac 固有の部分を Objective-C++、画面を HTML / CSS と小さな JavaScript モジュールに分けました。ユーザーが差し替えられるのは HTML と CSS です。機材の見た目を変えても音声処理と配線の意味は保たれます。

C++ は [JUCE](https://juce.com/) などオーディオ開発の既存資産が多く、今回必要な Mac の Core Audio と AppKit を Objective-C++ から直接扱えます。[Rust の CPAL](https://github.com/RustAudio/cpal) も入出力の候補で、所有権と型による安全性は魅力です。今回は Mac のプロセス別取得、デバイス制御、OS 標準の WebView を優先し、言語をまたぐ独自バインディングの範囲を小さくしました。JUCE は依存ライブラリに含めていません。

```text
HTML / CSS / JS     patch-io <command>     MCP client
      │                      │                 │ stdio
OS WebView                   │           patch-io mcp
      │                      └───────┬─────────┘
      │ native bridge                │ local IPC
      └─────────────── Service ──────┘
                     /        \
     patches.json ← Store     validate → Plan → PlanMailbox
                                                │
     input streams → ClockBridge → Mixer ←──────┘
                                     ├──→ primary output
                                     ├──→ ClockBridge → additional output
                                     └──→ atomic meters → Service
```

### 共通の画面

- `ui/index.html`、`ui/style.css`、`ui/node.css`、`ui/app.js`、`ui/skins.js`、`ui/icons.js` を CMake がローカル文書にまとめます。実行時にファイルサーバーは起動しません。Mac は WKWebView、Windows は WebView2、Linux は WebKitGTK を使用します。OS にある描画エンジンを使う構成です。
- Mac の `native/mac/bridge.mm` はメインフレームに限定してリクエストを受け、シリアルキューで処理します。外部ナビゲーションを拒否し、Web コンテンツプロセスが終了したときは音声を停止します。Linux / Windows の `native/desktop/app.cpp` は [webview](https://github.com/webview/webview) 経由で組み込み文書とネイティブ側を接続します。
- アプリ全体と各ノードに個別の Shadow DOM を使用します。スロットに既存の操作部を挿入し、端子とケーブルを実際のチャンネル位置から再計算します。画面外の設定ダイアログはユーザー CSS の影響を受けにくい構成です。プレビュー中に別の操作で同じスキンが変わると、下書きを残し、誤った上書きを止めます。
- `native/core/skin.cpp` で HTML の要素・属性、必須スロット、深さ、サイズ、CSS の読み込み構文を制限します。画面側でも許可された DOM を組み立て直します。CSP は外部接続を禁止します。CSS の表示内容そのものはユーザーの管理範囲です。

### 制御と永続化

- `native/core/model.cpp` がパッチの型と制約を検証します。1 文書で最大 32 パッチ、各パッチ最大 36 ノードと 256 本の片チャンネル接続、変更は一度に 256 件までです。入力 → バス → 出力の 3 段で、経路は左右別です。複数の送り先や、複数入力の加算、L→R も許可します。
- 同じデバイス・入出力方向・チャンネルペアの重複、同一仮想デバイスへの折り返し、既知のループバック元への出力を拒否します。外部アプリのルーティング、別名のデバイスやマイクとスピーカーの音響的な回り込みまで検出することはできません。
- `native/core/service.cpp` が制御要求を直列化します。変更は複製した文書に適用して検証し、実行プランを作成してから同じディレクトリの一時ファイルを経由して置き換えます。保存の失敗時に動作中のグラフを先に変更しません。`revision` は文書内容から作る競合検出用の値です。
- 起動中のプロセスが最大 40 件の取り消し履歴を持ちます。ゲインの連続ドラッグは 1 回の履歴にまとめます。パッチ切り替えや機器構成変更は停止を伴い、配線・ゲイン・バランス・ミュート・名前・スキンは動作中にも変更可能です。音声開始状態は保存しません。
- `native/control/ipc.cpp` は macOS / Linux では Unix ドメインソケット、Windows では同じユーザーの名前付きパイプを使用します。同じユーザーで動作するプログラムは制御可能です。Web のポートや遠隔操作サーバーは使いません。`native/control/mcp.cpp` は JSON-RPC の標準入出力と読み取り専用の同梱資料を提供します。

保存先は以下のディレクトリの `patches.json` です。`PATCH_IO_HOME` で専用ディレクトリを指定すれば、通常の設定とは独立して起動できます。GUI、CLI、MCP で同じ設定を使うときは同じ値を指定します。システム間で移行する場合は CLI の `export` と `import` を使用します。

| OS | 既定の場所 |
| --- | --- |
| macOS | `~/Library/Application Support/Patch-IO/` |
| Windows | `%LOCALAPPDATA%\Patch-IO\` |
| Linux | `$XDG_CONFIG_HOME/Patch-IO/` または `~/.config/Patch-IO/` |

### ネイティブの音声処理

1. `native/audio/engine.cpp` が開始時に選択中の全デバイスとペアの存在を確認します。最初の実出力をマスタークロックとし、それ以外の入出力には 1 書き手・1 読み手のリングバッファを置きます。実出力がないパッチは内部クロックの 48 kHz、256 フレームで動きます。
2. `native/audio/mixer.cpp` が固定長の `Plan` を使い、ステレオ 32-bit float を最大 256 フレームずつ処理します。3 つのスロットを atomic exchange で受け渡し、ミキサーのコールバック内で JSON、ファイル I/O、ヒープ確保、制御用ロックを使いません。
3. ゲインとバランスを各段に適用し、左右別に配線先へ加算します。ゲインは短いランプで変化させ、接続・切断時のケーブルの振幅は約 4 ms で遷移します。バス内部のヘッドルームを維持し、最終出力で ±1 に制限します。ピークは制限前に測ります。コンプレッサーや自動音量調整は含みません。
4. `ClockBridge` は窓付き sinc の係数表を制御側で事前計算し、隣接する位相を補間します。バッファの充足率を平滑化して機器間のクロックずれに追従します。不足時は無音を補い、あふれたときは古い音を遅れて再生し続けないよう、読み手がバッファを再充填します。遅延はサンプルレート、機器のバッファ、入出力数に依存します。
5. メーターは atomic 変数を経由して GUI / CLI / MCP に返します。元の音声サンプルを制御層へ渡す機能や録音ファイルの自動保存はありません。デバイス監視は UI の更新から独立し、動作中は約 1 秒間隔でバックエンドが検出できる異常を確認します。

### OS アダプター

- **macOS**　`native/mac/core_audio.mm` は [AUHAL](https://developer.apple.com/library/archive/technotes/tn2091/_index.html) で物理・仮想デバイスの入出力を開きます。機器の UID とチャンネルペアを保存し、モノラル入力を左右に複製します。モノラル出力は左右平均です。[Core Audio の Process Tap](https://developer.apple.com/documentation/coreaudio/capturing-system-audio-with-core-audio-taps) と非公開の集約デバイスでシステムと個別アプリの再生音を扱います。システム入力から自プロセスと個別に選択したアプリのプロセスを除外します。終了時は Audio Unit、集約デバイス、Tap の順に解放します。
- **Windows**　WASAPI の明示的なデバイス ID を使います。出力ごとのループバックは `loop:` で始まる入力として提示します。
- **Linux**　PulseAudio を優先し、利用できなければ ALSA を試します。PulseAudio の `.monitor` をシステム音声入力として扱います。Windows と Linux は `native/desktop/devices.cpp` が [miniaudio](https://github.com/mackron/miniaudio) に 48 kHz ステレオを要求します。
- **別アプリから選択する仮想入力**　この版では [BlackHole](https://github.com/ExistentialAudio/BlackHole) など OS が列挙した仮想デバイスを利用します。パッチはアプリ内の配線で、パッチごとに OS 用のドライバーを生成する機能は含みません。
