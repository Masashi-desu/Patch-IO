import {icon, shell, link, versionLabel} from './common.mjs';
import {packages, releasesURL, sourceURL} from '../releases.mjs';

const systems = [
  { name:'macOS', icon:'apple', file:packages.mac, target:'14.2 以降', arch:'Apple Silicon / Intel',
    build:'Apple Clang と macOS 14.2 以降の SDK を使います。Universal 版または手元の Mac 用にビルドできます。',
    text:'ZIP を展開し、Patch-IO.app を任意の場所に移して開きます。アドホック署名版は Developer ID 署名と公証を行っていないため、セキュリティ設定により起動できない場合があります。' },
  { name:'Windows', icon:'windows', file:packages.windows, target:'WebView2 Runtime', arch:'x64',
    build:'Visual Studio の C++ デスクトップ開発環境と CMake が必要です。Windows 実機での動作は未確認です。',
    text:'フォルダーごと展開して、bin フォルダーを残したまま Patch-IO.exe を開きます。Windows 実機での動作は未確認です。' },
  { name:'Linux', icon:'linux', file:packages.linuxX64, target:'Ubuntu 24.04', arch:'x64',
    text:'uname -m が x86_64 の場合はこちらです。GTK 3 と WebKitGTK 4.1 が必要です。実機での画面表示と音声入出力は未確認です。' },
  { name:'Linux', icon:'linux', file:packages.linuxArm64, target:'Ubuntu 24.04', arch:'ARM64',
    text:'uname -m が aarch64 の場合はこちらです。GTK 3 と WebKitGTK 4.1 が必要です。仮想環境での画面表示と音声処理を確認しています。' },
];

function introduction({packs,release}) {
  if (packs) return `<p class="lead">お使いの OS と CPU に合うファイルを選んでください。</p>
    <div class="release-links">${link('guide/index.html','セットアップと初回起動')}${link('guide/testing.html#results','検証済みの範囲')}</div>`;
  const message = release
    ? 'GitHub Releases の「Assets」から、お使いの OS と CPU に合うファイルを選んでください。'
    : '初回リリースを準備しています。アプリの配布と更新情報の掲載は GitHub Releases で行います。今すぐ試すには、ソースからビルドしてください。';
  return `<p class="lead">${message}</p>
    <div class="release-links">
      <a class="button primary" href="${releasesURL}${release ? '/latest' : ''}">${release ? 'GitHub で最新版を見る' : 'GitHub Releases を見る'}${icon('external',18)}</a>
      ${link('guide/build.html','ソースからビルド')}
    </div>`;
}

function fileLink({name,arch,file,icon:logo},pack,available) {
  if (pack) return `<a class="button ${logo==='apple' ? 'primary' : 'secondary'}" download href="downloads/${file}">
      <span class="sr-only">${name} ${arch} をダウンロード </span>${icon('download',17)}${file.endsWith('.zip') ? 'ZIP':'TAR.GZ'}・${(pack.size/1000000).toFixed(1)} MB</a>
    <span>${file}</span>`;
  if (available) return `<a class="text-link" href="${releasesURL}/latest">GitHub で入手${icon('external',16)}</a><span>${file}</span>`;
  return link('guide/build.html#'+name.toLowerCase(),'ビルド手順');
}

export function download(data) {
  const title = data.packs || data.release ? 'ダウンロード' : '入手方法と対応環境';
  const content = `<div class="container releases">
    <div class="kicker">Patch-I/O &nbsp; / &nbsp; ${versionLabel(data)}</div>
    <h1 class="page-heading">${title}</h1>
    ${introduction(data)}
    <section class="releases-list" aria-label="OS ごとの対応環境">
      ${systems.map(system=>{
        const {name,icon:logo,file,text,build,target,arch} = system;
        const pack = data.packs?.find(item=>item.name===file);
        const available = data.release?.assets.includes(file);
        return `<div class="release">
          <div class="product">${icon(logo,28)}<div><h2>${name}</h2><p>${arch}</p></div></div>
          <div class="requirements"><h3>${target}</h3><p>${pack || available ? text : build ?? text}</p></div>
          <div class="file">${fileLink(system,pack,available)}</div>
        </div>`;
      }).join('')}
    </section>
    <aside class="release-notes">
      <h2>インストールの前に</h2>
      <ul>
        <li>アプリごとの音声取り込みは macOS 版で利用できます。Intel Mac での起動や、マイクとアプリ音の実取り込みは未検証です。</li>
        <li>会議アプリへ音を送るには、BlackHole などの仮想オーディオデバイスを別途用意します。<a href="guide/routing.html#send">接続方法を見る</a></li>
        <li>Linux ではファイル名の大文字と小文字を区別する場所に展開します。実行手順は <a href="guide/index.html#install">初回起動のガイド</a> をご覧ください。</li>
      </ul>
      <div class="release-links">${data.packs
        ? `<a class="text-link" href="downloads/SHA256SUMS.txt">${icon('list',17)}SHA-256 一覧</a>${link('guide/build.html','ソースからビルド')}`
        : link(sourceURL,'GitHub でソースを見る')+link('guide/testing.html#results','検証済みの範囲')+(data.release ? link(releasesURL,'リリース一覧') : '')}</div>
    </aside>
  </div>`;
  return shell({...data, content, title, type:'download', description:'Patch-I/O の macOS、Windows、Linux 版の入手方法、GitHub Releases、対応環境、動作確認の状況とセットアップ手順。'});
}
