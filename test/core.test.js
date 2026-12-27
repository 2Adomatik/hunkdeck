const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {parsePatch,totals,outline,withNotes}=require('../src/core');
const build=require('../build');
const basic='--- a/dir/x.ts\n+++ b/dir/x.ts\n@@ -4,2 +4,2 @@ fn\n x\n-before\n+after\n';
const two=basic+'@@ -12 +12 @@\n-hello\n+world\n';
const cli=path.join(__dirname,'../cli.js');
test('keeps hunk boundaries, line numbers and paths',()=>{
  const slides=parsePatch(two.replaceAll('\n','\r\n'));
  assert.equal(slides[0].file,'dir/x.ts');
  assert.equal(slides[0].rows[1].old,5);
  assert.equal(slides[0].rows[2].new,5);
  assert.equal(slides[1].line,12);
  assert.deepEqual(totals(slides),{files:1,plus:2,minus:2});
});
test('header-like content inside a hunk is source',()=>{
  const result=parsePatch('--- a/a\n+++ b/a\n@@ -1 +1 @@\n--- text\n+++ text');
  assert.equal(result[0].rows[1].text,'++ text');
});
test('empty sides and no-newline markers',()=>{
  const result=parsePatch('--- /dev/null\n+++ b/new\n@@ -0,0 +1 @@\n+x\n\\ No newline at end of file\n--- a/old\n+++ /dev/null\n@@ -1 +0,0 @@\n-y\n');
  assert.deepEqual(result.map(s=>s.kind),['Added','Deleted']);
  assert.equal(result[0].rows[1].mark,'\\');
  assert.equal(result[1].file,'old');
});
test('metadata, path with spaces and binary payload',()=>{
  const result=parsePatch('diff --git a/x a b/y a\nsimilarity index 100%\nrename from x a\nrename to y a\ndiff --git a/p.png b/p.png\nGIT binary patch\nliteral 5\nPAYLOAD');
  assert.equal(result[0].file,'y a');assert.equal(result[1].kind,'Binary');
  assert.ok(!JSON.stringify(result).includes('PAYLOAD'));
});
test('mode changes survive a text hunk',()=>{
  const [s]=parsePatch('diff --git a/dir/x.ts b/dir/x.ts\nold mode 100644\nnew mode 100755\n'+basic);
  assert.equal(s.meta[1],'new mode 100755');
});
test('decodes quoted UTF-8 paths',()=>{
  const [s]=parsePatch(String.raw`--- "a/\303\251"
+++ "b/\303\251"
@@ -1 +1 @@
-a
+b`);
  assert.equal(s.file,'é');
});
test('does not silently accept incomplete, empty or combined patches',()=>{
  assert.throws(()=>parsePatch(''),/Нет изменений/);
  assert.throws(()=>parsePatch('diff --cc test'),/слияния/);
  assert.throws(()=>parsePatch(basic.trim().split('\n').slice(0,-1).join('\n')),/Неполный/);
  assert.throws(()=>parsePatch(basic+'+extra'),/Лишняя/);
});
test('outline permits annotations and reordering but never rewrites diff rows',()=>{
  const slides=parsePatch(two),plan=outline(slides).reverse();
  plan[0].note='check the rest';plan[0].rows=[];
  const result=withNotes(slides,plan);
  assert.equal(result[0].note,'check the rest');
  assert.equal(result[0].rows[0].text,'hello');
  assert.throws(()=>withNotes(slides,[plan[0],plan[0]]),/не соответствует/);
  assert.throws(()=>withNotes(slides,[]),/каждый слайд/);
});
test('embedded closing tags and Unicode round-trip as data',()=>{
  const slides=parsePatch(basic);
  slides[0].note='</script><img src=x> Δ';
  const page=build(slides);
  assert.ok(!page.includes(slides[0].note));
  const embedded=page.match(/id="data">(.+?)<\/script>/)[1];
  assert.deepEqual(JSON.parse(embedded),slides);
});
test('CLI stdin emits HTML or JSON',()=>{
  const run=args=>execFileSync(process.execPath,[cli,...args],{input:two,encoding:'utf8'});
  assert.equal(JSON.parse(run(['--outline'])).length,2);
  assert.equal(run(['-']),build(parsePatch(two)));
});
test('Markdown contains notes and locations without patch contents or raw mentions',()=>{
  const slides=parsePatch(basic);
  slides[0].note='Example @team <div>';
  const result=require('../src/core').reviewMarkdown(slides);
  assert.match(result,/dir\/x\.ts\*\* · строка 4/);
  assert.match(result,/Example/);
  assert.doesNotMatch(result,/after|before|@team|<div>/);
});
test('standalone document matches source',()=>{
  assert.equal(build(),fs.readFileSync(path.join(__dirname,'../hunkdeck.html'),'utf8').replace(/\r\n/g,'\n'));
});
