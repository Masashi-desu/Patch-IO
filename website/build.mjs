import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parse} from 'parse5';
import {guides} from './templates/common.mjs';
import {home} from './templates/home.mjs';
import {guidePage} from './templates/docs.mjs';
import {download} from './templates/download.mjs';
import {latestRelease} from './releases.mjs';

const site = dirname(fileURLToPath(import.meta.url));
const root = dirname(site);
const read = file => readFileSync(join(root,file),'utf8');
const mode = process.argv[2];
if (mode && !['--without-downloads','--release','--github'].includes(mode)) throw new Error('Unknown build mode ' + mode);
const version = read('CMakeLists.txt').match(/project\(PatchIO VERSION ([\d.]+)/)?.[1];
if (!version) throw new Error('Patch-I/O version missing in CMakeLists.txt');
const out = join(root,'build-pages');
const temp = mkdtempSync(join(root,'build-pages-new-'));
const write = (path,text) => writeFileSync(join(temp,path),text);
const copy = (from,to) => copyFileSync(join(root,from),join(temp,to));

function markdown(slug) {
  if (['index','routing','customize'].includes(slug)) return read(`website/content/${slug}.md`);
  if (slug === 'build') {
    const text = read('README.md').split('## ソースからビルド\n')[1]?.split('\n## ')[0];
    if (!text) throw new Error('Build instructions missing from README.md');
    return '# ソースからビルド\n' + text.trimStart().replace(/^\*\*(macOS|Linux|Windows)\*\* では/gm,'## $1\n\n$1 では');
  }
  return read(`docs/${slug}.md`);
}

// Index the rendered headings and visible text. Code samples are searchable,
// while navigation, preview markup and the app stylesheet stay out of results.
function sections(page,guide) {
  const results = [];
  const attr = (node,key) => node.attrs?.find(a=>a.name===key)?.value;
  function visit(node,inside=false) {
    if (['button','style','script','template','svg'].includes(node.tagName)
      || ['lab-view js-only','code-bar','shot'].includes(attr(node,'class'))) return;
    if (node.tagName==='article') inside=true;
    if (inside && /^h[1-3]$/.test(node.tagName)) {
      const id = attr(node,'id');
      results.push({page:guide.name, url:guide.slug+'.html'+(id?'#'+id:''), text:''});
    }
    if (inside && node.nodeName==='#text' && results.length) results.at(-1).text += node.value;
    for (const child of node.childNodes ?? []) visit(child,inside);
    if (inside && results.length) {
      if (/^h[1-3]$/.test(node.tagName)) {
        results.at(-1).title = results.at(-1).text.trim();
        results.at(-1).text = '';
      }
      if (['p','li','td','th','pre'].includes(node.tagName)) results.at(-1).text += '\n';
    }
  }
  visit(parse(page));
  return results.map(entry=>({...entry,text:entry.text.replace(/\s+/g,' ').trim()}));
}

try {
  const hasPackages = existsSync(join(root,'dist/SHA256SUMS.txt'));
  if (mode === '--release' && !hasPackages) throw new Error('dist/SHA256SUMS.txt is required for a release');
  const packs = mode === '--release'
    ? JSON.parse(execFileSync('python3',[join(site,'bundle.py'),'prepare',temp],{encoding:'utf8'}))
    : null;
  const release = mode === '--github' ? await latestRelease() : null;
  const data = {version,packs,release};
  for (const dir of ['guide','assets','images','examples/skins']) mkdirSync(join(temp,dir),{recursive:true});
  for (const asset of ['site.css','docs.css','appearance.js','demo.js','site.js']) copy('website/assets/'+asset,'assets/'+asset);
  copy('ui/icon.svg','assets/icon.svg');
  for (const name of ['default','analog','graphite','mcp']) copy(`docs/images/${name}.png`,`images/${name}.png`);
  for (const name of ['check','design','routing']) copy(`website/images/${name}.png`,`images/${name}.png`);
  for (const file of ['level-check.json','skins/graphite.css','skins/graphite.html','skins/needle.css','skins/needle.html']) {
    copy('examples/'+file,'examples/'+file);
  }
  write('.nojekyll','');
  write('index.html',home(data));
  write('download.html',download(data));
  const style = read('ui/node.css');
  const search = [];
  for (const guide of guides) {
    const html = guidePage(data,guide,markdown(guide.slug),style);
    write(`guide/${guide.slug}.html`,html);
    search.push(...sections(html,guide));
  }
  write('assets/search.js',read('website/assets/search.js') + `\ninitGuideSearch(${JSON.stringify(search)});\n`);

  if (existsSync(out)) {
    if (!existsSync(join(out,'.nojekyll')) || !existsSync(join(out,'guide/customize.html')))
      throw new Error('The existing build-pages directory is not a generated Patch-I/O site.');
    rmSync(out,{recursive:true});
  }
  renameSync(temp,out);
  console.log(`Patch-I/O v${version}: ${guides.length} guides, ${packs?.length ?? 0} local downloads, GitHub release ${release?.tag ?? 'none'} → ${out}`);
} finally {
  rmSync(temp,{force:true,recursive:true});
}
