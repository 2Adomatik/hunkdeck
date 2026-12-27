#!/usr/bin/env node
'use strict';
const fs=require('node:fs');
const {parsePatch,outline,withNotes}=require('./src/core');
const build=require('./build');
const args=process.argv.slice(2);
const help=[
  'node cli.js [ПАТЧ|-] [--outline | --notes plan.json] [-o report.html]',
  'Читает unified diff в UTF-8 из файла или stdin. По умолчанию пишет в stdout.',
  'Параметр -o создаёт новый файл без перезаписи существующих.',
  'HTML содержит исходный код. Проверьте его перед отправкой.'
].join('\n');

function main() {
  if (args.includes('--help') || (args.length===0 && process.stdin.isTTY)) return console.log(help);
  let input,output,notes,plan=false;
  while (args.length) {
    const arg=args.shift();
    if (arg==='--outline') plan=true;
    else if (arg==='--notes' && args.length) notes=args.shift();
    else if (arg==='-o' && args.length) output=args.shift();
    else if (input || (arg.startsWith('-') && arg!=='-')) throw Error(help);
    else input=arg;
  }
  if (plan && notes) throw Error(help);
  const slides=parsePatch(fs.readFileSync(input && input!=='-'?input:0,'utf8'));
  const arranged=notes?withNotes(slides,JSON.parse(fs.readFileSync(notes,'utf8').replace(/^\uFEFF/,''))):slides;
  const result=plan?JSON.stringify(outline(slides),null,2)+'\n':build(arranged);
  if (output) fs.writeFileSync(output,result,{flag:'wx'});
  else process.stdout.write(result);
}
try {main();} catch (e) {
  console.error(e instanceof SyntaxError?'Неверный формат плана JSON.':e.code?'Ошибка файла. '+e.code:e.message);
  process.exitCode=1;
}
