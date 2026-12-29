import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, utimesSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {comparePages, siteDigest} from './pages.mjs';

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(),'patch-io-site-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,'index.html'),'Patch-I/O');
  return dir;
}

test('The Pages digest tracks file paths and bytes, including deletions and reverts',t=>{
  const dir = fixture(t);
  mkdirSync(join(dir,'guide'));
  const page = join(dir,'guide/index.html');
  const other = join(dir,'guide/other.html');
  writeFileSync(page,'初回');
  const original = siteDigest(dir);
  writeFileSync(join(dir,'site-sha256.txt'),original+'\n');
  utimesSync(page,1,1);
  assert.equal(siteDigest(dir),original);
  writeFileSync(page,'変更');
  assert.notEqual(siteDigest(dir),original);
  writeFileSync(page,'初回');
  renameSync(page,other);
  assert.notEqual(siteDigest(dir),original);
  renameSync(other,page);
  writeFileSync(join(dir,'test.png'),Buffer.from([0,255,1]));
  assert.notEqual(siteDigest(dir),original);
  rmSync(join(dir,'test.png'));
  assert.equal(siteDigest(dir),original);
  rmSync(page);
  assert.notEqual(siteDigest(dir),original);
});

test('Pages publishes once, skips identical builds and retries unpublished changes',async t=>{
  const dir = fixture(t);
  const base = 'https://example.org/Patch-IO';
  const initial = await comparePages(dir,base,()=>new Response(null,{status:404}));
  assert.ok(initial.changed);
  const marker = readFileSync(join(dir,'site-sha256.txt'),'utf8');
  assert.equal(marker,initial.digest+'\n');
  for (const url of [base,base+'/']) {
    const result = await comparePages(dir,url,(request,options)=>{
      assert.equal(request.pathname,'/Patch-IO/site-sha256.txt');
      assert.ok(request.searchParams.has('check'));
      assert.equal(options.cache,'no-store');
      return new Response(marker);
    });
    assert.equal(result.changed,false);
  }
  writeFileSync(join(dir,'index.html'),'Updated');
  const run = ()=>comparePages(dir,base,()=>new Response(marker));
  assert.equal((await run()).changed,true);
  assert.equal((await run()).changed,true);
});

test('An unavailable or malformed Pages marker must not trigger publication', async t=>{
  const dir = fixture(t);
  const base = 'https://example.org';
  for (const status of [403,429,500,503]) {
    await assert.rejects(comparePages(dir,base,()=>new Response(null,{status})),/HTTP/);
  }
  await assert.rejects(comparePages(dir,base,()=>new Response('<html>error</html>')),/Invalid/);
  await assert.rejects(comparePages(dir,base,()=>Promise.reject(new Error('offline'))),/offline/);
  assert.equal(existsSync(join(dir,'site-sha256.txt')),false);
});
