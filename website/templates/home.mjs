import {guides, icon, link, shell} from './common.mjs';
import {mixer} from './mixer.mjs';

const views = [
  {name:'スタンダード', key:'default', text:'マイクとシステム音を混ぜて、配信と手元のモニターへ。', alt:'入力2つから Main Mix を通り、BlackHole とヘッドフォン用の機器に分岐した標準画面'},
  {name:'アナログ', key:'analog', text:'ミックスバスにだけ、ピークに合わせて針が動くアナログメーターを適用。', alt:'ミックスバスをアナログメーターに変更したテスト音の画面'},
  {name:'グラファイト', key:'graphite', text:'全体をダークカラーに。サイドバーを右へ移し、バスにはアナログメーターを組み合わせています。', alt:'グラファイトで配色とサイドバーの位置を変えた画面'},
];
const features = [
  ['routes','ドラッグで配線','マイクと再生音を混ぜて、配信先と手元のヘッドフォンへ振り分けます。','routing'],
  ['skin','自由なスキン','HTML と CSS で、画面全体もノード単体も自分好みのデザインに。','customize'],
  ['terminal','CLI・MCP 連携','コマンドや AI エージェントから、配線の変更や音量の調整ができます。','agents'],
];
const faq = [
  ['どの OS で使えますか？', 'macOS 14.2 以降、Windows x64、Linux（Ubuntu 24.04 の x64 / ARM64）向けに用意しています。アプリごとの音声取り込みと、取り込み中に元の再生を止める機能は Mac 版で使えます。', 'download.html','動作環境を確認する'],
  ['会議アプリのマイクとして使えますか？','Mac では BlackHole などの仮想オーディオデバイスを用意し、Patch-I/O の出力と会議アプリのマイクに同じデバイスを選びます。「ボイスチャット」から始めて、会議相手の声を送り返さないよう共有したい音だけを加えます。','guide/routing.html#send','配信・通話向けの配線を見る'],
  ['コードを書かずに見た目を変えられますか？','はい。「デザイン」で対象を選び、プリセットを切り替えて「適用」を押します。アプリ全体のテーマと各ノードのスキンは組み合わせて使えます。','guide/customize.html','プリセットと配色を試す'],
  ['音声データは外部に送信されますか？','音声は端末内で処理し、指定した出力先に送ります。CLI と MCP でも、音声そのものは返しません。連携したクライアントは機器名の取得や出力先の変更、音声処理の開始ができるため、信頼できるクライアントを使ってください。','guide/architecture.html','処理の仕組みを読む'],
  ['音を出さずに動作を確認できますか？','初期パッチの「サウンドチェック」には、テスト音と内部メーターだけが接続されています。出力が「レベルチェック」だけであることを確認してから「開始」を押すと、スピーカーを使わずに信号を確認できます。','guide/index.html#check','サウンドチェックの手順を見る'],
];

function gallery() {
  return `<section class="showcase section" id="skins" aria-labelledby="skin-title">
    <div class="container">
      <div class="showcase-intro">
        <div>
          <div class="kicker">SKINS</div>
          <h2 id="skin-title">自分の機材みたいに。</h2>
          <p class="lead">バスだけにアナログメーターを付けたり、画面全体をダークカラーにしたり。<br>3 通りの組み合わせを、実際のアプリ画面で見比べられます。</p>
        </div>
        ${link('guide/customize.html','スキンの作り方')}
      </div>
      <div class="gallery">
        <div class="view-options" role="group" aria-label="アプリの画面を選択">
          ${views.map(({name,key},i)=>`<a href="images/${key}.png" data-screen="${key}" class="view-option" ${i===0?'aria-current="true"':''}><span class="swatch ${key}"></span>${name}</a>`).join('')}
        </div>
        <div class="screen-wrap">
          <div class="frame">
            <div class="frame-bar" aria-hidden="true"><i></i><i></i><i></i><b>Patch-I/O</b> </div>
            <div class="frame-pictures">
            ${views.map(({key,alt},i)=>`<a href="images/${key}.png" class="shot" data-zoom ${i?'inert aria-hidden="true"':''}>
              <img src="images/${key}.png" alt="${alt}" loading="lazy" width="1340" height="810"><span class="zoom">${icon('zoom')}<span class="sr-only">拡大</span></span></a>`).join('')}
            </div>
          </div>
        </div>
        <p class="screen-caption" aria-live="polite">${views.map(({text},i)=>`<span ${i?'aria-hidden="true"':''}>${text}</span>`).join('')}</p>
      </div>
    </div>
  </section>`;
}
export function home(data) {
  const cta = data.packs || data.release ? 'ダウンロード' : '入手方法';
  const content = `
    <section class="hero" aria-labelledby="tagline">
      <div class="container hero-inner">
        <div class="hero-copy">
          <p class="eyebrow">${icon('waveform',23)}VIRTUAL AUDIO MIXER</p>
          <h1 id="tagline">音の流れを、<br>思いのままに<span>。</span></h1>
          <p class="description">マイクやアプリの音を、好きな出力先へ。<br>Patch-I/O は、配線も見た目も自由に変えられる<br class="wide-break">デスクトップ用の仮想ミキサーです。</p>
          <div class="actions"><a class="button primary" href="download.html">${icon('download')}${cta}</a>
          <a class="button secondary" href="guide/index.html">${icon('book')}使い方を見る</a></div>
          <ul class="platforms" aria-label="対応 OS">
            <li>${icon('apple',17)}macOS</li><li>${icon('windows',15)}Windows</li><li>${icon('linux',18)}Linux</li>
          </ul>
        </div>
        ${mixer()}
      </div>
    </section>
    <section class="features" id="features" aria-label="主な機能">
      <div class="container feature-list">
        ${features.map(([symbol,title,body,slug])=>`<a class="feature" href="guide/${slug}.html">
          <span class="feature-icon">${icon(symbol,25)}</span>
          <div><h2>${title}${icon('arrow',18)}</h2><p>${body}</p></div>
        </a>`).join('')}
      </div>
    </section>
    ${gallery()}
    <section class="section guide-panel" id="guides" aria-labelledby="guides-title">
      <div class="container two-col">
        <div>
          <div class="kicker">DOCUMENTATION</div>
          <h2 id="guides-title">使い方ガイド</h2>
          <p class="lead">最初の音量チェックから、コードで<br class="wide-break">操作する方法まで。</p>
          ${link('guide/index.html','ドキュメントを開く')}
        </div>
        <nav aria-label="目的から探す">
          ${guides.slice(0,5).map(({slug,name,intro,symbol})=>`<a href="guide/${slug}.html" class="guide-link">${icon(symbol,23)}
            <span><b>${name}</b><small>${intro}</small></span>${icon('arrow')}</a>`).join('')}
        </nav>
      </div>
    </section>
    <section class="section faq" id="faq" aria-labelledby="faq-title">
      <div class="container two-col">
        <div><div class="kicker">FAQ</div><h2 id="faq-title">よくある質問</h2></div>
        <div>${faq.map(([q,a,url,text])=>`<details>
          <summary>${q}${icon('more')}</summary>
          <div class="faq-answer"><p>${a}</p>${link(url,text)}</div>
        </details>`).join('')}</div>
      </div>
    </section>
    <section class="last">
      <div class="container">
        <div><img src="assets/icon.svg" alt="" width="78" height="78"><div><h2>Patch-I/O</h2><p>macOS・Windows・Linux 用</p></div></div>
        <a class="button primary" href="download.html">${icon('download')}${cta}</a>
      </div>
    </section>`;
  return shell({ ...data, type:'home', title:'音の流れを、思いのままに。',content,
    description:'Patch-I/O はマイクやアプリの音をつないで混ぜるデスクトップ用の仮想ミキサーです。実際の画面、HTML・CSS スキンの作り方、CLI・MCP の使い方を紹介します。' });
}
