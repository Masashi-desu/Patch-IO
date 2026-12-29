# Patch-I/O のデザインを作る

「デザイン」で **アプリ全体** またはパッチ内のノードを選びます。HTML と CSS の変更はプレビューに表示され、「適用」で保存されます。ノードの「…」からもそのノードのデザインを開けます。既存の入力・出力名を変えてもノード ID が同じならスキンは残ります。

![アナログメーターをミックスバスだけに適用した例](images/analog.png)

## まず試す

アプリのサイドバーで「サウンドチェック」を選び、開始します。Main Mix のノードで「アナログメーター」に切り替え、入力のゲインを変えると指針が動きます。値は左右のピークの大きい方です。VU の平均値やラウドネスは示しません。

同じ操作をコマンドでも実行できます。以下では同梱 CLI を `patch-io` と表記します。各コマンドは対象の HTML と CSS を両方置き換えます。

```sh
patch-io graph
patch-io skin preset mix needle
patch-io skin preset @app graphite
patch-io skin get mix
patch-io skin apply mix --html examples/skins/needle.html --css examples/skins/needle.css
patch-io skin clear mix
patch-io skin clear @app
```

`mix` は初期パッチのバス ID です。新規パッチでは `graph` の `nodes[].id` で確認してください。CLI の `@app` は全パッチ共通です。`--css` だけを渡すと標準 HTML に戻ります。`--html` だけを渡すと追加 CSS を消します。既存のデザインを一部だけ変える場合は `skin get` で両方取得し、変更後に両方渡します。

## ノードの HTML

次のスロットをそれぞれちょうど 1 回入れます。実行時にアプリが通常の操作部に置き換えます。スロットを空のまま閉じてください。

```html
<slot name="header"></slot>
<section class="window">
  <strong>OUTPUT LEVEL</strong>
  <i class="indicator"></i>
  <slot name="channels"></slot>
</section>
<slot name="controls"></slot>
```

```css
.panel {
  --surface: #262725;
  --color: #ffa356;
  --text: #fff6e5;
  --sub: #d4c9b6;
  --edge: #131719;
  --rail: #4a443c;
  border-radius: 8px;
}
.window { margin: 16px 0; padding: 10px; background: #171813; }
.window strong { font: 10px ui-monospace, monospace; }
.indicator {
  display: block;
  width: calc(100% * var(--level, 0));
  height: 3px;
  background: var(--color);
  transition: width 65ms linear;
}
.channels { margin: 10px 0 0; }
:host([data-muted="true"]) .window { opacity: .55; }
```

`.panel` はノード全体です。`.header` には機器アイコンの `.badge` と名前の `.name`、`.channels` には `.channel[data-side="L"]` と `.channel[data-side="R"]`、`.controls` にはミュートボタンの `.speaker` とゲインの `.gain` が入ります。各チャンネルに `.meter`、`.meter-fill`、`.reading` があります。左右の端子はアプリがチャンネルの高さに合わせます。

| `.panel` から継承する CSS 変数 | 値 |
| --- | --- |
| `--level-l`、`--level-r` | −60〜0 dBFS を 0〜1 に正規化し、範囲外を切り詰めた値 |
| `--level` | 左右の大きい方。停止中は 0 |
| `--db-l`、`--db-r` | フェーダー後のピーク値。無信号は −120、クリップ時は正の値も取る |
| `--gain-db` | 設定ゲイン。−60〜+12 |
| `--balance` | −1 が左、0 が中央、+1 が右 |
| `--surface`、`--edge`、`--text`、`--sub`、`--rail`、`--color` | 背景、枠、文字、補助文字、メーターの溝、アクセントの色 |

`:host([data-kind="bus"])` のように種別で分岐できます。種別は `input`、`bus`、`output` です。ノードを包む要素は個々の Shadow DOM で分離しています。カスタムクラスにはアプリで使っている操作部と重複しない名前を付けてください。

## アプリ全体の HTML

```html
<slot name="sidebar"></slot>
<slot name="toolbar"></slot>
<slot name="canvas"></slot>
<slot name="status"></slot>
```

`.workspace` が最上位のグリッドです。`.sidebar`、`.toolbar`、`.canvas`、`.status` にそれぞれ対応する `grid-area` が設定されています。標準レイアウトのまま配色だけを変える場合は HTML を空にできます。例えば `.workspace { --brand: #166e60; --primary: #166e60; --tint: #e3f3ef; }` を CSS に入れます。`--node-bg`、`--node-line`、`--node-rail` で標準入出力ノードの色も指定できます。

同梱の `examples/skins/graphite.html` と `graphite.css` は右サイドバーとダーク配色の例です。ノードのアナログ指針は `examples/skins/needle.html` と `needle.css` を参照してください。ソース版では `ui/style.css` と `ui/node.css` が標準スタイルです。

![右サイドバーのグラファイトと、バスだけの指針スキン](images/graphite.png)

## 制約と復旧

- HTML 断片と CSS は UTF-8 で 1 対象あたり合計 64 KiB までです。空白だけの HTML は標準配置です。HTML は 16 階層までとし、空白やテキスト、終了タグを含めて小さく保ってください。
- 使用できる要素は `div section article header footer main aside strong small span p i b em code h1 h2 h3 hr br slot` です。属性は `class` とスロットの `name` に限ります。属性値は引用符で囲みます。
- JavaScript、イベント属性、外部画像、フォントやネットワークの読み込みは使用できません。CSS の `url()`、`image-set()`、`@import`、`@namespace`、`@font-face`、バックスラッシュによるエスケープは禁止です。グラデーションや影、疑似要素は利用できます。未対応の CSS 宣言は内蔵描画エンジンが無視する場合があります。
- CSS で操作部を隠した場合は ⌘ / Ctrl + Shift + D から「標準に戻す」→「適用」を選びます。CLI の `skin clear` でも解除できます。未信頼のスキンを適用する前に内容を確認してください。
- MCP からは `patch_style` を使います。`{"id":"mix","preset":"needle"}` はノード、`{"preset":"graphite"}` はアプリ全体に適用します。自作時は `preset` を省き、`html` と `css` の両方を指定します。両方空文字で標準に戻せます。
