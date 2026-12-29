# CLI と MCP で Patch-I/O を操作する

GUI、CLI、MCP が同じパッチを参照します。GUI か `patch-io serve` が音声エンジンを所有し、ほかのプロセスは同じログインユーザーのローカル IPC で操作します。起動していないときも CLI と MCP は読み込みと設定変更ができます。音声開始と履歴の操作には起動中のエンジンが必要です。

## Mac で CLI を使う

`Patch-IO.app` を /Applications に置いた例です。別の場所なら「エージェント連携」に表示されたパスを使います。ビルド直後のリポジトリ直下からは `cli="$PWD/build-macos/Patch-IO.app/Contents/Helpers/patch-io"` で始められます。

```sh
cli="/Applications/Patch-IO.app/Contents/Helpers/patch-io"
"$cli" --help
"$cli" status
"$cli" patch list
"$cli" devices
"$cli" graph
"$cli" export > "$HOME/Patch-IO-backup.json"
```

`export` は全パッチとテーマを含みます。`"$cli" import "$HOME/Patch-IO-backup.json"` で現在の設定全体を置き換えます。デバイス ID は端末に依存するので、別の端末では入出力を再確認してください。

### 実機の音を使わず配線を試す

GUI を起動して操作します。パッチを切り替えると動作中の音声処理が停止します。次はリポジトリ直下で実行する例です。アプリの同梱例は `Patch-IO.app/Contents/Resources/Examples/` にあります。

```sh
"$cli" apply examples/level-check.json --dry-run
"$cli" apply examples/level-check.json
"$cli" skin preset mix needle
"$cli" graph
"$cli" start
"$cli" meters
"$cli" node set mix gainDb -8 pan -0.25
"$cli" disconnect mix channel L R
"$cli" connect mix channel L R
"$cli" stop
```

この例は新規パッチ `lab` を作ります。再度使う場合は `"$cli" patch select lab` で選んでください。`meters --watch` は約 100 ms ごとに JSON を 1 行ずつ出します。Ctrl+C は表示を終了します。ミキサーを止めるコマンドは `stop` です。

GUI を使わない場合は別の端末で `"$cli" serve` を起動したままにします。同じ設定を使う GUI と `serve` は同時に起動できません。Mac の入力許可は GUI から取得し、許可が必要な配線は GUI を起動した状態で使うのがおすすめです。CLI 単体とアプリで OS の許可が共有されるとは限りません。

## MCP クライアントを接続する

![Codex 用設定のコピー画面](images/mcp.png)

サイドバーの「エージェント連携」で形式を選び、**設定をコピー** を押します。アプリを移動した場合はパスを更新してください。標準入出力を使います。HTTP の待受ポートや API キーはありません。登録したクライアントは音声の出力先変更や開始も実行できます。機器名、アプリ名、ノード名やカスタム HTML はデータとして扱ってください。

[Codex の MCP 設定](https://developers.openai.com/codex/mcp/) の例です。`~/.codex/config.toml` またはプロジェクトの `.codex/config.toml` にあるほかの設定を残して、次のテーブルを加えます。

```toml
[mcp_servers.patch-io]
command = "/Applications/Patch-IO.app/Contents/Helpers/patch-io"
args = ["mcp"]
```

`codex mcp get patch-io --json` で実行パスと引数を確認できます。`mcpServers` 形式を使うクライアントでは、次の項目をそのクライアントの設定に統合します。

```json
{
  "mcpServers": {
    "patch-io": {
      "command": "/Applications/Patch-IO.app/Contents/Helpers/patch-io",
      "args": ["mcp"]
    }
  }
}
```

### 6 つのツール

| MCP ツール | 操作 | 引数の例 |
| --- | --- | --- |
| `patch_state` | 選択中のグラフ、パッチ一覧、テーマ、状態、版を取得 | `{}` |
| `patch_devices` | 機器と利用可能なアプリを再列挙。入力取得は開始しない | `{}` |
| `patch_edit` | 変更配列をまとめて検証、反映 | `{"dryRun":true,"changes":[{"op":"node.set","id":"mix","gainDb":-4}]}` |
| `patch_style` | 1 ノードまたはアプリ全体のデザインを置換 | `{"id":"mix","preset":"needle"}` |
| `patch_transport` | 開始または停止 | `{"action":"stop"}` |
| `patch_monitor` | 1〜30 回、約 100 ms 間隔でメーター取得。停止中は 1 回で終了 | `{"samples":10}` |

**操作の流れ**　最初に `patch_state` を読み、現在の入力、出力、ミュートと `revision` を確認します。`patch_edit` に `dryRun: true` を付けてプレビューし、反映時は元の `revision` を `ifRevision` に指定します。ほかの操作と競合したらもう一度状態を取得します。`patch_style`、`patch_transport` の開始にも `ifRevision` を指定できます。停止は常に受け付けます。`dryRun` は設定の検証のみです。機器の接続や録音許可の成否は開始時に確認します。

### エージェントへの依頼例

> 今のパッチを読み、バスだけを黒い機材風のパネルにしてください。指針は実際のピークに連動させ、他のノード、配線、再生状態は維持してください。

> 動作中の出力を約 2 秒間確認し、左右の音量差と新しくクリップしたフレーム数を報告してください。音声は開始せず、設定も変えないでください。

### 読み取り用リソース

`resources/list` と `resources/read` で同梱内容を取得できます。任意のローカルファイルは開けません。

- `patch-io://docs/skins` はスロットと CSS 変数のガイドです。
- `patch-io://examples/needle.json` と `patch-io://examples/graphite.json` は `html` と `css` のオブジェクトです。前者に `id` を付けるとノード用 `patch_style` の引数になります。
- `patch-io://examples/level-check.json` はテスト音だけを使う変更配列です。`patch_edit` の `changes` に入れます。

## 編集操作の一覧

`apply FILE` と `patch_edit.changes` は同じ JSON 配列を受け付けます。配列内は順番に処理し、失敗した場合はまとめて破棄します。`apply -` は標準入力を読みます。選択中のパッチがノード操作の対象です。

| `op` | プロパティ |
| --- | --- |
| `patch.add` / `patch.duplicate` | `name` と任意の `id`。作成後に選択 |
| `patch.select` / `patch.remove` | パッチの `id` |
| `patch.rename` | `name` |
| `node.add` | `kind` は `input`、`bus`、`output`。`name`、接続先の `device`、任意の `id`。バスの `device` は省略 |
| `node.set` | `id` と、変更する `name`、`device`、`gainDb`、`pan`、`mute`、`muteOriginal`、`pair` |
| `node.remove` | `id`。関連する配線も削除 |
| `connect` / `disconnect` | `from` と `to` はノード ID。`out` と `in` に `L` または `R` を指定。両方省略で L→L、R→R |
| `skin` | `html`、`css` と、ノード用なら `id`。`id` 省略で全体 |

`id` は半角英数字と `-`、`_` の 1〜64 文字です。`gainDb` は −60〜+12、`pan` は −1〜+1、`mute` と `muteOriginal` は真偽値です。既定はそれぞれ 0、0、false、false です。プログラムから出力を追加する場合は必要に応じて明示的に `mute: true` を指定してください。`pair` は 0 が CH 1–2、1 が CH 3–4 です。Mac は実チャンネル数に応じて最大 31、Windows / Linux は 0 を使います。

`device` には `devices` で列挙された ID をそのまま使います。`tone` は 440 Hz、−20 dBFS のテスト信号で、物理出力につなぐと実際に音が鳴ります。`meter` は外部に出さない内部出力です。Mac の `system` と `app:...` でのみ `muteOriginal` を有効にできます。

`meters` の `levels` はノード ID をキーにしたオブジェクトです。`leftDb` / `rightDb` はフェーダー後のピークで、減衰表示を含みます。`clipFrames` は開始後に左右のどちらかが 0 dBFS を超えたフレーム数です。区間内のクリップ数は終了値から開始値を引きます。`frames` は処理済みフレーム数、`underruns` と `overruns` は機器間のバッファ不足 / あふれの回数です。音声サンプルは返しません。
