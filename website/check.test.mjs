import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'parse5';
import {guides} from './templates/common.mjs';
import {download} from './templates/download.mjs';
import {latestRelease, packages, releasesURL, sourceURL} from './releases.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)),'../build-pages');
const read = name => readFileSync(join(root,name));
const files = new Set(readdirSync(root,{recursive:true}).map(path=>path.replaceAll('\\','/')));
const pages = ['index.html','download.html',...guides.map(guide=>'guide/'+guide.slug+'.html')];
function inspect(file) {
  const html = read(file).toString();
  const errors = [], tags = [], ids = new Set(), duplicates = [], refs = [];
  function visit(el) {
    if (el.tagName) {
      const attr = Object.fromEntries(el.attrs.map(a=>[a.name,a.value]));
      tags.push({tag:el.tagName,attr});
      if (attr.id) {
        if (ids.has(attr.id)) duplicates.push(attr.id);
        ids.add(attr.id);
      }
      for (const key of ['src','href']) if (attr[key]!==undefined) {
        refs.push({target:attr[key],tag:el.tagName});
      }
    }
    el.childNodes?.forEach(visit);
    if (el.content) visit(el.content);
  }
  visit(parse(html,{onParseError:e=>errors.push([e.code,e.startLine])}));
  return {html,errors,ids,duplicates,refs,tags};
}
const docs = Object.fromEntries(pages.map(url=>[url,inspect(url)]));
for (const [file,{html,tags,refs,errors,duplicates,ids}] of Object.entries(docs)) {
  test('Valid structure and labels — '+file,()=>{
    assert.deepEqual(errors,[]);
    assert.deepEqual(duplicates,[]);
    assert.doesNotMatch(html,/\bundefined\b|\/Users\/|localhost:\d|127\.0\.0\.1:|<!-- (?:palette|samples) -->/);
    for (const tag of ['h1','main','title']) assert.equal(tags.filter(t=>t.tag===tag).length,1);
    for (const {tag,attr} of tags) {
      if (tag==='img') assert.equal(typeof attr.alt,'string');
      if (attr['aria-controls']) assert.ok(ids.has(attr['aria-controls']));
      if (attr['aria-labelledby']) assert.ok(ids.has(attr['aria-labelledby']));
    }
  });
  test('Links and assets under /Patch-IO/ — '+file,()=>{
    const base = 'https://example.org/Patch-IO/';
    for (const {target,tag} of refs) {
      assert.ok(target && !target.startsWith('/'),target);
      if (target.startsWith('https://')) {
        assert.equal(tag,'a','No external assets');
        continue;
      }
      const url = new URL(target,base+file);
      assert.ok(url.href.startsWith(base),target);
      const path = decodeURIComponent(url.pathname.slice('/Patch-IO/'.length));
      assert.ok(files.has(path),path);
      if (url.hash) assert.ok(docs[path]?.ids.has(decodeURIComponent(url.hash.slice(1))),target);
    }
    for (const [,id] of html.matchAll(/url\(#([\w-]+)\)/g)) assert.ok(ids.has(id),id);
  });
}
test('All pages can be reached from the landing page',()=>{
  const seen = new Set();
  function walk(name) {
    if (!docs[name] || seen.has(name)) return;
    seen.add(name);
    for (const {target} of docs[name].refs) walk(new URL(target,'https://site.test/'+name).pathname.slice(1));
  }
  walk('index.html');
  assert.deepEqual([...seen].sort(),[...pages].sort());
  assert.ok(files.has('.nojekyll'));
  for (const file of files) assert.doesNotMatch(file,/^\.git|\.DS_Store|\.app\/|\.env|node_modules|source\.zip/);
});
test('Every page shares the same appearance controls and sets the theme before styling',()=>{
  for (const [file,{tags,html}] of Object.entries(docs)) {
    assert.match(html,/@media \(prefers-reduced-motion:no-preference\) \{ @view-transition \{navigation:auto\}/,file);
    const buttons = tags.filter(t=>t.tag==='button' && t.attr['data-theme']);
    assert.deepEqual(buttons.map(t=>t.attr['data-theme']),['light','dark'],file);
    assert.ok(buttons.every(t=>t.attr['aria-label'] && t.attr.type==='button'),file);
    const init = tags.findIndex(t=>t.attr.src?.endsWith('assets/appearance.js'));
    assert.ok(init >= 0 && init < tags.findIndex(t=>t.attr.rel==='stylesheet'),file);
    assert.ok(!('defer' in tags[init].attr) && !('async' in tags[init].attr),file);
  }
});
test('The mixer, skin preview and direct guide links have usable initial states',()=>{
  const {tags} = docs['index.html'];
  const byClass = name => tags.filter(t=>t.attr.class?.split(' ').includes(name));
  assert.ok(!tags.some(t=>t.tag==='figcaption'));
  assert.equal(byClass('meter-hit').length,1);
  const options = byClass('view-option');
  const shots = byClass('shot');
  assert.equal(options.length,3);
  assert.equal(shots.length,options.length);
  for (const [i,{attr}] of options.entries()) {
    assert.equal(attr['aria-current']==='true',i===0);
    assert.equal(shots[i].attr.href,attr.href);
    assert.equal('inert' in shots[i].attr,i!==0);
    assert.equal(shots[i].attr['aria-hidden']==='true',i!==0);
  }
  assert.deepEqual(byClass('guide-link').map(t=>t.attr.href),guides.slice(0,5).map(g=>'guide/'+g.slug+'.html'));
});
test('The offline search index includes only existing articles and anchors',()=>{
  const payload = read('assets/search.js').toString().match(/\ninitGuideSearch\((\[.*\])\);\s*$/s)?.[1];
  assert.ok(payload);
  const sections = JSON.parse(payload);
  const indexed = new Set();
  for (const section of sections) {
    const [name,id] = section.url.split('#');
    const target = docs['guide/'+name];
    assert.ok(target && (!id || target.ids.has(id)),section.url);
    assert.ok(section.title);
    indexed.add(name);
    assert.doesNotMatch(section.text,/shadowrootmode|@layer patchDefaults/);
  }
  assert.equal(indexed.size,guides.length);
  assert.ok(sections.some(section=>section.url==='skins.html#node' && section.text.includes('--level')));
});
test('Examples match the app and code snippets stay inert',()=>{
  for (const name of ['skins/graphite.html','skins/needle.html','skins/graphite.css','skins/needle.css','level-check.json']) {
    assert.deepEqual(read('examples/'+name),read('../examples/'+name));
  }
  assert.match(docs['guide/customize.html'].html,/&lt;slot name=&quot;controls&quot;&gt;/);
  assert.ok(!docs['guide/skins.html'].tags.some(({tag})=>tag==='slot'));
});
test('Desktop downloads match the published SHA-256 list',()=>{
  if (!files.has('downloads/SHA256SUMS.txt')) {
    assert.ok(!files.has('downloads'));
    assert.ok(!docs['download.html'].html.includes('href="downloads/'));
    for (const file of ['download.html','guide/build.html']) {
      assert.ok(docs[file].refs.some(ref=>ref.target===sourceURL),file);
    }
    assert.ok(docs['download.html'].refs.some(ref=>ref.target===releasesURL));
    assert.ok(docs['guide/index.html'].refs.some(ref=>ref.target===releasesURL));
    return;
  }
  const list = read('downloads/SHA256SUMS.txt').toString().trim().split('\n');
  assert.equal(list.length,4);
  const links = docs['download.html'].refs.map(ref=>ref.target);
  for (const row of list) {
    const [sum,file] = row.split('  ');
    assert.ok(links.includes('downloads/'+file),file);
    assert.equal(createHash('sha256').update(read('downloads/'+file)).digest('hex'),sum);
  }
});
test('Before a release, link to Releases and build instructions without a broken latest link',async()=>{
  const release = await latestRelease(()=>new Response(null,{status:404}));
  assert.equal(release,null);
  const html = download({version:'0.1.0',release});
  assert.match(html,/初回リリースを準備/);
  assert.ok(html.includes(`href="${releasesURL}"`));
  assert.doesNotMatch(html,/releases\/latest|href="downloads\//);
  for (const os of ['macos','windows','linux']) assert.ok(html.includes('guide/build.html#'+os));
});
test('Published releases point to GitHub, with build instructions for missing platforms',async()=>{
  const mac = {name:packages.mac,state:'uploaded',size:1234};
  const info = {tag_name:'v1.2.3',assets:[mac,{...mac,name:packages.windows,state:'starter'},
    {...mac,name:packages.linuxArm64,size:0},{...mac,name:'source.zip'}]};
  const load = data=>latestRelease(()=>Response.json(data));
  for (const override of [{draft:true},{prerelease:true},{assets:[]},{assets:info.assets.slice(1)}]) {
    assert.equal(await load({...info,...override}),null);
  }
  const release = await load(info);
  assert.deepEqual(release,{tag:'v1.2.3',assets:[packages.mac]});
  const html = download({version:'2.0.0',release});
  assert.ok(html.includes(`href="${releasesURL}/latest"`));
  assert.match(html,/v1\.2\.3/);
  assert.ok(html.includes(packages.mac) && !html.includes(packages.windows));
  assert.ok(html.includes('guide/build.html#windows') && !html.includes('guide/build.html#macos'));
  assert.doesNotMatch(html,/初回リリースを準備|href="downloads\/|2\.0\.0/);
  await assert.rejects(latestRelease(()=>new Response(null,{status:403})),/HTTP 403/);
  await assert.rejects(load({}),/Invalid GitHub release/);
});
