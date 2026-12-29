import {Marked, Renderer} from 'marked';
import {codeBlock, escape, guides, icon, shell} from './common.mjs';
import {palette, samples} from './palette.mjs';

const anchors = {
  'macOS':'macos', 'Windows':'windows', 'Linux':'linux',
  'まず試す':'try', 'ノードの HTML':'node', 'アプリ全体の HTML':'app', '制約と復旧':'limits',
  'Mac で CLI を使う':'cli', '実機の音を使わず配線を試す':'example',
  'MCP クライアントを接続する':'mcp', '6 つのツール':'tools',
  'エージェントへの依頼例':'prompts', '読み取り用リソース':'resources','編集操作の一覧':'commands',
  '今回の検証結果':'results', '初回に入力許可を確認する場合':'permissions',
};
function article(guide,source,style) {
  const headings = [];
  const parser = new Marked({gfm:true,renderer:{
    heading({text,depth}) {
      const name = text.replace(/ \{#[-a-z\d]+\}$/, '');
      if (depth === 1) return `<h1>${escape(name)}</h1>`;
      const id = text.match(/ \{#([-a-z\d]+)\}$/)?.[1] || anchors[text] || 'section-' + (headings.length + 1);
      headings.push({name,id,depth});
      return `<h${depth} id="${id}"><a href="#${id}">${escape(name)}</a></h${depth}>`;
    },
    code({text,lang}) {return codeBlock(lang,text);},
    table(token) {
      const label = (headings.at(-1)?.name || guide.name) + 'の表';
      return `<div class="table-wrap" tabindex="0" role="region" aria-label="${escape(label)}">${Renderer.prototype.table.call(this,token)}</div>`;
    },
    image({href,text}) {
      const isSmall = href.endsWith('/check.png');
      return `<a class="shot" href="../${escape(href)}" data-zoom>
        <img src="../${escape(href)}" alt="${escape(text)}" width="${isSmall?1150:1340}" height="${isSmall?705:810}" loading="lazy">
        <span class="zoom">${icon('zoom',18)}<span class="sr-only">拡大</span></span></a>`;
    },
    html({text}) {
      if (text.trim()==='<!-- palette -->') return palette(style);
      if (text.trim()==='<!-- samples -->') return samples();
      return escape(text);
    },
  }});
  let body = parser.parse(source);
  if (guide.slug === 'agents') {
    body = body.replace('</h3>',`</h3><p><a href="../examples/level-check.json" download>配線例の level-check.json を保存</a></p>`);
  }
  if (guide.slug === 'skins') {
    body = body.replace('</h1>',`</h1><p class="see-also"><a href="customize.html#palette">配色を試す</a><span> / </span><a href="customize.html#examples">実例のダウンロード</a></p>`);
  }
  const toc = `<nav class="toc" aria-label="このページの目次"><p>このページの内容</p>${headings.map(({name,id,depth})=>
    `<a href="#${id}" class="lv${depth}">${escape(name)}</a>`).join('')}</nav>`;
  return {body,toc};
}

function contents(active) {
  return `<nav class="chapters" aria-label="ガイド一覧">${guides.map(({slug,symbol,name},i)=>{
    const group = {0:'使い方',2:'カスタマイズ',4:'連携と開発'}[i];
    return `${group ? `<p>${group}</p>` : ''}<a href="${slug}.html" ${active===slug?'aria-current="page"':''}>${icon(symbol,17)}${name}</a>`;
  }).join('')}</nav>`;
}
function adjacent(guide, next) {
  if (!guide) return '';
  return `<a class="${next?'next':'previous'}" href="${guide.slug}.html">
    <span>${next?'次のページ':'前のページ'}</span>
    <b>${next?'':icon('back',17)}${guide.name}${next?icon('arrow',17):''}</b></a>`;
}
export function guidePage(data,guide,source,style) {
  const {body,toc} = article(guide,source,style);
  const index = guides.indexOf(guide);
  const sidebar = contents(guide.slug);
  const search = `<button class="open-search js-only" type="button" aria-haspopup="dialog" aria-label="ガイドを検索" hidden>
    ${icon('search',17)}<span>ガイドを検索</span></button>`;
  const content = `<div class="doc-layout">
    <aside class="doc-side" aria-label="ドキュメントのナビゲーション">
      <a class="doc-brand" href="index.html">${icon('book',21)}ドキュメント</a>
      ${search}
      ${sidebar}
    </aside>
    <div class="doc-main">
      <div class="mobile-tools">
        <details class="mobile-index"><summary>${icon('list',18)}ドキュメントの目次${icon('more',18)}</summary>${sidebar}${toc}</details>
        ${search}
      </div>
      <div class="breadcrumb"><a href="../index.html">Patch-I/O</a><span> / </span><a href="index.html">ドキュメント</a></div>
      <article class="prose">${body}</article>
      <nav class="paging" aria-label="前後のドキュメント">${adjacent(guides[index-1],false)}${adjacent(guides[index+1],true)}</nav>
    </div>
    <aside class="doc-contents" aria-label="記事のナビゲーション">${toc}</aside>
  </div>
  <dialog id="search-dialog" aria-label="ガイドを検索">
    <div class="search-bar">
      ${icon('search',21)}
      <input type="search" aria-label="検索キーワード" placeholder="ガイドを検索" autocomplete="off" autofocus>
      <form method="dialog"><button type="submit" aria-label="検索を閉じる">${icon('close',21)}</button></form>
    </div>
    <p class="search-status" role="status"></p>
    <nav class="search-results" aria-label="検索結果"></nav>
  </dialog>`;
  return shell({...data, type:'docs', title:guide.name, description:guide.intro, content});
}
