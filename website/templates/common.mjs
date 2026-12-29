const shapes = {
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/>',
  book: '<path d="M12 6C9 4 6 3.8 2 4.5V19c4-.7 7-.5 10 1 3-1.5 6-1.7 10-1V4.5C18 3.8 15 4 12 6Zm0 0v14"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H4m6 6-6-6 6-6"/>',
  external: '<path d="M5 19 19 5M6.5 5H19v12.5"/>',
  more: '<path d="m6 9 6 6 6-6"/>',
  menu: '<path d="M3.5 7.5h17m-17 9h17"/>',
  close: '<path d="m5 5 14 14m0-14L5 19"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M4 16a2 2 0 0 1-2-2V5a3 3 0 0 1 3-3h9a2 2 0 0 1 2 2"/>',
  tick: '<path d="m4 12 5 5L20 6"/>',
  zoom: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6M7 10h6m-3 3V7"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  routes: '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h7.5"/>',
  sliders: '<path d="M5 3v10m0 4v4m7-18v3m0 5v10m7 0v-5m0-5V3"/><rect x="3" y="13" width="4" height="4" rx="1"/><rect x="10" y="6" width="4" height="5" rx="1"/><rect x="17" y="11" width="4" height="5" rx="1"/>',
  code: '<path d="m7 6-6 6 6 6m10-12 6 6-6 6m-4-15-2 18"/>',
  terminal: '<rect width="20" height="16" x="2" y="4" rx="3"/><path d="m6 9 3 3-3 3m6 0h5"/>',
  layers: '<path d="m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  skin: '<path d="M12 3a9 9 0 1 0 0 18c2.8 0 3.2-1.7 2.1-3.3-1-1.5.1-3.2 2.6-3.2H18c2.3 0 3.5-1.6 3.5-3.9C21.5 6.4 17.2 3 12 3Z"/><g fill="currentColor" stroke="none"><circle cx="6.7" cy="12.5" r="1.35"/><circle cx="9" cy="8" r="1.35"/><circle cx="13.4" cy="7" r="1.35"/><circle cx="17.2" cy="10" r="1.35"/></g>',
  waveform: '<path d="M2 10v4m4-8v12m4-16v20m4-15v10m4-12v14m4-9v4"/>',
  help: '<circle cx="12" cy="12" r="9.5"/><path d="M9 9a3 3 0 1 1 4.5 2.6c-.9.6-1.5 1-1.5 2.4m0 3h.01"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 1.5v2m0 17v2M1.5 12h2m17 0h2M4.6 4.6 6 6m12 12 1.4 1.4m0-14.8L18 6M6 18l-1.4 1.4"/>',
  moon: '<path d="M20.7 14.1A9 9 0 0 1 9.9 3.3 9 9 0 1 0 20.7 14.1Z"/>',
  up: '<path d="M12 20V4m-7 7 7-7 7 7"/>',
  list: '<path d="M9 6h12M9 12h12M9 18h12M3 6h.5M3 12h.5M3 18h.5"/>',
  audio: '<path d="M4 15H2V9h2l6-5v16l-6-5Zm10-6a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>',
  apple: '<path fill="currentColor" stroke="none" d="M17.2 1.3c.2 1.5-.5 2.9-1.3 3.7-.8.9-2 1.6-3.3 1.5-.2-1.2.5-2.7 1.3-3.5.8-.9 2.1-1.6 3.3-1.7Zm4 15.6c-.5 1.4-1 2.2-1.8 3.3-1 1.5-2 2.7-3.6 2.5-1.4-.1-1.9-.8-3.6-.8s-2.3.8-3.6.8c-1.5 0-2.6-1.4-3.6-2.9-2.7-3.8-3.1-9.3-.4-12 1-1 2.4-1.6 3.9-1.6 1.4 0 2.7.9 3.7.9 1 0 2.7-1.1 4.3-1 1.5.1 3.4.6 4.6 2.3-3.6 2.3-3 7.2.1 8.5Z"/>',
  windows: '<path d="M2 2h9.2v9.2H2zM12.8 2H22v9.2h-9.2zM2 12.8h9.2V22H2zM12.8 12.8H22V22h-9.2z" fill="currentColor" stroke="none"/>',
  linux: '<path d="M8 9V6c0-5 8-5 8 0v3c0 1 1.4 2.1 2.1 4 1.1 2.9 1.1 5.7-.6 6.8-1.3.9-3 .9-5.5.9s-4.2 0-5.5-.9c-1.7-1.1-1.7-3.9-.6-6.8C6.6 11.1 8 10 8 9Z"/><path d="m10.7 8 1.3.8 1.3-.8m-3-2h.01m3.39 0h.01M6 17l-3 3 5 1 1-1m9-3 3 3-5 1-1-1M9 12l-1 2m7-2 1 2"/>',
};
export function icon(name, size = 20) {
  if (!shapes[name]) throw new Error('Unknown icon ' + name);
  return `<svg class="icon icon-${name}" width="${size}" height="${size}" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"
    stroke-linejoin="round" aria-hidden="true">${shapes[name]}</svg>`;
}

export const escape = value => String(value).replace(/[&<>"']/g, ch =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch]);
export const link = (url, text) => `<a class="text-link" href="${url}">${text}${icon('arrow',18)}</a>`;

export const guides = [
  {slug:'index', name:'はじめに', symbol:'book', intro:'インストールから、最初のサウンドチェックまで。'},
  {slug:'routing', name:'音声の配線とモニター', symbol:'routes', intro:'マイクとアプリの音を混ぜて、手元と配信先に振り分けます。'},
  {slug:'customize', name:'見た目を変える', symbol:'skin', intro:'プリセットを試し、好きな色の CSS を作ってみましょう。'},
  {slug:'skins', name:'HTML・CSS リファレンス', symbol:'code', intro:'スロット、メーターの値、使える要素と制限を調べます。'},
  {slug:'agents', name:'CLI と MCP', symbol:'terminal', intro:'配線、スキンの適用、レベルの取得を自動化します。'},
  {slug:'architecture', name:'アーキテクチャ', symbol:'layers', intro:'OS ごとの音声処理と、設定を共有する仕組みを紹介します。'},
  {slug:'build', name:'ソースからビルド', symbol:'sliders', intro:'macOS、Windows、Linux 向けにビルドします。'},
  {slug:'testing', name:'テストと確認範囲', symbol:'tick', intro:'テスト手順と、実機で確認できている範囲をまとめました。'},
];

function brand(base) {
  return `<a href="${base}index.html" class="brand" aria-label="Patch-I/O ホーム"><img width="41" height="41" src="${base}assets/icon.svg" alt="">Patch-I/O</a>`;
}
export function versionLabel({version, packs, release}) {
  return release ? escape(release.tag) : (packs ? 'v' : '開発版 v') + version;
}

export function shell({title, description, type, content, version, packs, release}) {
  const home = type === 'home', docs = type === 'docs';
  const base = docs ? '../' : '';
  const index = home ? '' : base + 'index.html';
  const fullTitle = home ? 'Patch-I/O — ' + title : title + ' | Patch-I/O';
  const cta = packs || release ? 'ダウンロード' : '入手方法';
  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escape(fullTitle)}</title>
  <meta name="description" content="${escape(description)}">
  <meta name="color-scheme" content="light dark">
  <meta name="theme-color" content="#ffffff">
  <meta property="og:locale" content="ja_JP">
  <meta property="og:type" content="${docs ? 'article' : 'website'}">
  <meta property="og:site_name" content="Patch-I/O">
  <meta property="og:title" content="${escape(fullTitle)}">
  <meta property="og:description" content="${escape(description)}">
  <link rel="icon" href="${base}assets/icon.svg" type="image/svg+xml">
  <script src="${base}assets/appearance.js"></script>
  ${home || docs ? '<style>@media (prefers-reduced-motion:no-preference) { @view-transition {navigation:auto} }</style>' : ''}
  <link rel="stylesheet" href="${base}assets/site.css">
  ${docs ? '<link rel="stylesheet" href="../assets/docs.css">' : ''}
  <script src="${base}assets/site.js" defer></script>
  ${docs ? '<script src="../assets/search.js" defer></script>' : ''}
  ${home ? '<script src="assets/demo.js" defer></script>' : ''}
</head>
<body class="${type}" id="top">
  <a class="skip" href="#main">本文へ移動</a>
  <header class="topbar">
    <div class="container bar">
      ${brand(base)}
      <nav class="nav" id="navigation" aria-label="メイン">
        <a href="${index}#features">機能</a>
        <a href="${index}#skins">スキン</a>
        <a href="${base}guide/index.html" ${docs ? 'aria-current="page"' : ''}>ドキュメント</a>
        <a href="${index}#faq">よくある質問</a>
      </nav>
      <a class="button dark top-download" href="${base}download.html">${icon('download',17)}${cta}</a>
      <button type="button" class="menu-toggle js-only" aria-label="メニュー" aria-expanded="false" aria-controls="navigation">${icon('menu',23)}${icon('close',23)}</button>
    </div>
  </header>
  <main id="main">${content}</main>
  <footer>
    <div class="container footer">
      <div>${brand(base)}<p>Virtual Audio Mixer · ${versionLabel({version,packs,release})}</p></div>
      <nav aria-label="フッター">
        <a href="${base}guide/index.html">使い方</a>
        <a href="${base}guide/customize.html">スキンの作り方</a>
        <a href="${base}guide/agents.html">CLI・MCP</a>
        <a href="${base}download.html">${cta}</a>
      </nav>
      <div class="theme-pill js-only" role="group" aria-label="サイトの表示テーマ">
        <button type="button" data-theme="light" aria-label="ライトモード" title="ライトモード">${icon('sun',18)}</button>
        <button type="button" data-theme="dark" aria-label="ダークモード" title="ダークモード">${icon('moon',18)}</button>
      </div>
      <a class="to-top" aria-label="ページ上部へ" href="#top">${icon('up',18)}</a>
    </div>
  </footer>
  <dialog class="lightbox" aria-label="画面を拡大表示">
    <div class="viewer-bar"><p></p><span>スクロールで画像を移動</span><form method="dialog"><button aria-label="閉じる" autofocus>${icon('close',22)}</button></form></div>
    <div class="viewer-body"><img alt=""></div>
  </dialog>
</body>
</html>`;
}

export const codeBlock = (language, text) => `<div class="code-block"><div class="code-bar"><span>${escape(language || 'text')}</span>
  <button type="button" class="copy js-only">${icon('copy',15)}${icon('tick',15)}<span aria-live="polite">コピー</span></button></div>
  <pre tabindex="0"><code>${escape(text)}</code></pre></div>`;
