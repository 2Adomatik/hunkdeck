'use strict';

// Git quotes paths containing tabs, newlines and sometimes non-ASCII bytes.
function pathName(value) {
  let name=value.split('\t')[0];
  if (name.startsWith('"') && name.endsWith('"')) {
    name=name.slice(1,-1).replace(/\\(?:[0-7]{3}|.)/g,seq=>{
      if (seq.length===4) return String.fromCharCode(parseInt(seq.slice(1),8));
      return ({'\\t':'\t','\\n':'\n','\\r':'\r'})[seq] ?? seq.slice(1);
    });
    try { name=new TextDecoder('utf-8',{fatal:true}).decode(Uint8Array.from(name,c=>c.charCodeAt(0))); }
    catch { /* Leave unusual mixed byte paths readable. */ }
  }
  return name.replace(/^[ab]\//,'');
}

function parsePatch(text) {
  if (text.length>5*1024*1024) throw Error('Патч больше 5 МиБ. Выберите меньше файлов.');
  if (text.includes('\0')) throw Error('Нужен патч в UTF-8. Создайте его командой git diff --output=changes.diff');
  const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/);
  const slides=[];
  let file=null, h=null, oldLeft=0, newLeft=0, oldLine, newLine;
  function add(data) {
    if (slides.length>=1500) throw Error('Over 1,500 slides. Select fewer files.');
    slides.push({id:slides.length+1,title:'',note:'',...data});
  }
  function finish() {
    if (!file) return;
    if (!file.count && file.meta.length) {
      add({file:file.path,kind:file.binary?'Binary':'Metadata',heading:'',rows:file.meta.map(text=>({text,mark:' '}))});
    }
    file=null;
  }
  const start=path=>({path,meta:[],count:0,binary:false});
  for (let i=0;i<lines.length;i++) {
    const line=lines[i];
    if (h && line.startsWith('\\ No newline')) {
      h.rows.push({mark:'\\',text:line.slice(2)});continue;
    }
    if (h && (oldLeft || newLeft)) {
      const mark=line[0];
      if (!['+','-',' '].includes(mark)) throw Error('Неполный блок у строки '+(i+1)+'. Проверьте исходный diff.');
      const row={mark,text:line.slice(1)};
      if (mark!=='+') { row.old=oldLine++;oldLeft--; }
      if (mark!=='-') { row.new=newLine++;newLeft--; }
      if (oldLeft<0 || newLeft<0) throw Error('Неверный размер блока у строки '+(i+1)+'.');
      h.rows.push(row);
      continue;
    }
    h=null;
    if (/^diff --(cc|combined) |^@@@/.test(line)) throw Error('Объединённые diff слияния не поддерживаются. Сравните две версии.');
    if (line.startsWith('diff --git ')) {
      finish();
      const names=line.slice(11);
      const split=names.match(/^("(?:[^"\\]|\\.)*"|\S.*?) ("b\/.*"|b\/.*)$/);
      file=start(pathName(split?split[2]:names));continue;
    }
    if (line.startsWith('--- ') && lines[i+1]?.startsWith('+++ ')) {
      if (file?.count || file?.hasHeader) finish();
      const from=pathName(line.slice(4)), to=pathName(lines[++i].slice(4));
      file??=start('');
      file.path=to==='/dev/null'?from:to;
      file.hasHeader=true;
      file.kind=from==='/dev/null'?'Added':to==='/dev/null'?'Deleted':'Modified';
      continue;
    }
    if (!file) continue;
    const match=line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/);
    if (match) {
      oldLine=Number(match[1]);oldLeft=Number(match[2]??1);
      newLine=Number(match[3]);newLeft=Number(match[4]??1);
      h={file:file.path,kind:file.kind||'Modified',heading:match[5].trim(),rows:[],
        line:file.kind==='Deleted'?oldLine:newLine,range:line};
      if (!file.count && file.meta.length) h.meta=file.meta.slice();
      add(h);
      h=slides.at(-1);
      file.count++;
    } else if (line.startsWith('@@')) throw Error('Нераспознанный заголовок блока в строке '+(i+1)+'.');
    else if (/^(?:Binary files |GIT binary patch)/.test(line)) {
      file.binary=true;file.meta.push('Бинарное содержимое пропущено.');
    } else if (/^(?:old mode |new mode |new file mode |deleted file mode |rename (?:from|to) |copy (?:from|to) |similarity index )/.test(line)) {
      file.meta.push(line);
      if (/^(rename|copy) to /.test(line)) file.path=line.replace(/^(rename|copy) to /,'');
    } else if (file.count && /^[+-]/.test(line) && line!=='-- ') {
      throw Error('Лишняя строка за границей блока под номером '+(i+1)+'.');
    }
  }
  if (oldLeft || newLeft) throw Error('Неполный патч. Добавьте последний блок целиком.');
  finish();
  if (!slides.length) throw Error('Нет изменений. Используйте обычный git diff без цветовых кодов.');
  return slides;
}
function outline(slides) {
  return slides.map(({id,file,range,title,note})=>({id,file,range:range||'',title,note}));
}
function withNotes(slides,plan) {
  if (!Array.isArray(plan) || plan.length!==slides.length) throw Error('Добавьте каждый слайд ровно один раз.');
  const available=new Map(slides.map(s=>[s.id,s]));
  return plan.map(entry=>{
    const slide=available.get(entry?.id);
    if (!slide || slide.file!==entry.file || (slide.range||'')!==entry.range)
      throw Error('План не соответствует патчу. Создайте план заново.');
    if (typeof entry.note!=='string' || entry.note.length>1200 || typeof entry.title!=='string' || entry.title.length>100)
      throw Error('Используйте обычный текст, до 100 символов для заголовка и до 1200 для заметки.');
    available.delete(slide.id);
    return {...slide,title:entry.title,note:entry.note};
  });
}
function totals(slides) {
  let plus=0, minus=0;
  for (const s of slides) for (const row of s.rows) {
    if (row.mark==='+') plus++;
    if (row.mark==='-') minus++;
  }
  return {files:new Set(slides.map(s=>s.file)).size,plus,minus};
}
// A GitHub-ready reading order. Leave patch lines out and escape notes as text.
function reviewMarkdown(slides) {
  function plain(text) {
    return text.replace(/\s+/g,' ').replace(/[\\`*_{}[\]()<>#!|~@]/g, c=>'&#'+c.charCodeAt(0)+';');
  }
  const {files,plus,minus}=totals(slides);
  const lines=['## Порядок проверки','', 'Файлов '+files+' · +'+plus+' / −'+minus, ''];
  slides.forEach((s,i)=>{
    const label=plain(s.title||s.file);
    const ref=plain(s.file)+(s.line?' · '+(s.kind==='Deleted'?'до изменения, ':'')+'строка '+s.line:'');
    lines.push((i+1)+'. **'+label+'**'+(s.title?' — '+ref:ref.slice(label.length)));
    if (s.note) lines.push('   '+plain(s.note));
  });
  return lines.concat(['','[HunkDeck](https://github.com/2Adomatik/hunkdeck)','']).join('\n');
}
if (typeof module!=='undefined') module.exports={parsePatch,totals,outline,withNotes,reviewMarkdown};
