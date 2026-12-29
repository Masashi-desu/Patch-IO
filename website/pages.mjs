import {createHash} from 'node:crypto';
import {appendFileSync, lstatSync, readFileSync, readdirSync, writeFileSync} from 'node:fs';
import {join, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const marker = 'site-sha256.txt';

// Include the URL of every file as well as its bytes. Ignore build timestamps,
// checkout location and the marker itself so that retries are idempotent.
export function siteDigest(root) {
  const tree = createHash('sha256');
  const paths = readdirSync(root, {recursive:true}).map(path=>path.split(sep).join('/')).sort();
  for (const path of paths) {
    const file = join(root,path);
    const stat = lstatSync(file);
    if (stat.isDirectory()) continue;
    if (!stat.isFile()) throw new Error('Unexpected Pages entry: '+path);
    if (path === marker) continue;
    const sum = createHash('sha256').update(readFileSync(file)).digest();
    tree.update(path).update('\0').update(sum);
  }
  return tree.digest('hex');
}

async function publishedDigest(base, request) {
  const url = new URL(marker,base.replace(/\/?$/,'/'));
  if (url.protocol !== 'https:') throw new Error('Expected an HTTPS Pages URL');
  url.searchParams.set('check',String(Date.now()));
  const response = await request(url,{cache:'no-store',signal:AbortSignal.timeout(15000)});
  if (response.status === 404) return null; // First deployment or a site without a marker.
  if (!response.ok) throw new Error('Pages returned HTTP '+response.status);
  const digest = (await response.text()).trim();
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Invalid Pages digest');
  return digest;
}

export async function comparePages(root, base, request = fetch) {
  const digest = siteDigest(root);
  const previous = await publishedDigest(base,request);
  const changed = digest !== previous;
  if (changed) writeFileSync(join(root,marker),digest+'\n');
  return {changed,digest,previous};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../build-pages/',import.meta.url));
  const {changed,digest,previous} = await comparePages(root,process.argv[2]);
  console.log('Published:',previous ?? 'none','\nGenerated:',digest);
  appendFileSync(process.env.GITHUB_OUTPUT,`changed=${changed}\ndigest=${digest}\n`);
}
