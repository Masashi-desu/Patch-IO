import {icon, shell, link} from './common.mjs';

const systems = [
  { name:'macOS', icon:'apple', file:'Patch-IO-macOS.zip', target:'14.2 以降', arch:'Apple Silicon / Intel',
    text:'ZIP を展開し、Patch-IO.app を任意の場所に移して開きます。ローカルのアドホック署名のみで、Developer ID 署名と公証は行っていません。セキュリティ設定により起動できない場合があります。' },
  { name:'Windows', icon:'windows', file:'Patch-IO-Windows-x64.zip', target:'WebView2 Runtime', arch:'x64',
    text:'フォルダーごと展開して、bin フォルダーを残したまま Patch-IO.exe を開きます。Windows 実機での動作は未確認です。' },
  { name:'Linux', icon:'linux', file:'Patch-IO-Linux-x64.tar.gz', target:'Ubuntu 24.04', arch:'x64',
    text:'uname -m が x86_64 の場合はこちらです。GTK 3 と WebKitGTK 4.1 が必要です。実機での画面表示と音声入出力は未確認です。' },
  { name:'Linux', icon:'linux', file:'Patch-IO-Linux-arm64.tar.gz', target:'Ubuntu 24.04', arch:'ARM64',
    text:'uname -m が aarch64 の場合はこちらです。GTK 3 と WebKitGTK 4.1 が必要です。仮想環境での画面表示と音声処理を確認しています。' },
];
export function download(data) {
  const title = data.packs ? 'ダウンロード' : '入手方法と対応環境';
  const packages = new Map((data.packs || []).map(item => [item.name,item]));
  const content = `<div class="container releases">
    <div class="kicker">Patch-I/O &nbsp; / &nbsp; v${data.version}</div>
    <h1 class="page-heading">${title}</h1>
    <p class="lead">${data.packs ? 'お使いの OS と CPU に合うファイルを選んでください。' : 'このサイトにはアプリの配布ファイルを同梱していません。ソースからのビルド手順をご覧ください。'}<br>アプリごとの音声取り込みは macOS 版で利用できます。</p>
    <div class="release-links">${link('guide/index.html','セットアップと初回起動')}${link('guide/testing.html#results','検証済みの範囲')}</div>
    <section class="releases-list" aria-label="OS ごとのパッケージ">
      ${systems.map(({name,icon:logo,file,text,target,arch})=>{
        const pack = packages.get(file);
        return `<div class="release">
          <div class="product">${icon(logo,28)}<div><h2>${name}</h2><p>${arch}</p></div></div>
          <div class="requirements"><h3>${target}</h3><p>${text}</p></div>
          <div class="file">${pack ?
            `<a class="button ${logo==='apple' ? 'primary' : 'secondary'}" download href="downloads/${file}">
              <span class="sr-only">${name} ${arch} をダウンロード </span>${icon('download',17)}${file.endsWith('.zip') ? 'ZIP':'TAR.GZ'}・${(pack.size/1000000).toFixed(1)} MB</a>
              <span>${file}</span>` :
            link('guide/build.html','ビルド手順')}</div>
        </div>`;
      }).join('')}
    </section>
    <aside class="release-notes">
      <h2>インストールの前に</h2>
      <ul>
        <li>Mac の Intel 版は実機起動を未確認です。マイクやアプリ音の実取り込み、会議アプリへの送信も未検証です。</li>
        <li>会議アプリへ音を送るには、BlackHole などの仮想オーディオデバイスを別途用意します。<a href="guide/routing.html#send">接続方法を見る</a></li>
        <li>Linux ではファイル名の大文字と小文字を区別する場所に展開し、<code>./Patch-IO/bin/Patch-IO</code> で起動します。</li>
      </ul>
      <div class="release-links">${data.packs ? `<a class="text-link" href="downloads/SHA256SUMS.txt">${icon('list',17)}SHA-256 一覧</a>` : ''}${link('guide/build.html','ソースからビルド')}</div>
    </aside>
  </div>`;
  return shell({...data, content, title, type:'download', description:'Patch-I/O の macOS、Windows、Linux 版の入手方法、対応環境、動作確認の状況とセットアップ手順。'});
}
