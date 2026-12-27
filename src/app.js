const $=id=>document.getElementById(id);
const demo=[
  'diff --git a/src/session.ts b/src/session.ts',
  '--- a/src/session.ts',
  '+++ b/src/session.ts',
  '@@ -18,6 +18,9 @@ export function getSession(id: string) {',
  '   const session = cache.get(id);',
  '   if (!session) return null;',
  ' ',
  '-  if (session.expiresAt < Date.now()) return null;',
  '+  if (session.expiresAt <= Date.now()) {',
  '+    cache.delete(id);',
  '+    return null;',
  '+  }',
  '   return session;',
  ' }',
  'diff --git a/src/clock.ts b/src/clock.ts',
  '--- a/src/clock.ts',
  '+++ b/src/clock.ts',
  '@@ -6,3 +6,3 @@',
  ' export function expiresAt(ttlSeconds: number) {',
  '-  return Date.now() + ttlSeconds;',
  '+  return Date.now() + ttlSeconds * 1000;',
  ' }',
  'diff --git a/test/session.test.ts b/test/session.test.ts',
  '--- a/test/session.test.ts',
  '+++ b/test/session.test.ts',
  '@@ -40,1 +40,7 @@',
  ' });',
  '+',
  "+it('удаляет сессию в момент истечения срока', () => {",
  "+  cache.set('demo', { expiresAt: Date.now() });",
  "+  expect(getSession('demo')).toBeNull();",
  "+  expect(cache.has('demo')).toBe(false);",
  '+});',
  'diff --git a/docs/sessions.md b/docs/sessions.md',
  '--- a/docs/sessions.md',
  '+++ b/docs/sessions.md',
  '@@ -2,2 +2,3 @@',
  ' ## Срок жизни',
  '-Задайте TTL числом.',
  '+Задайте TTL в секундах. Сессия истекает в указанный момент.',
  '+При следующем обращении запись удаляется из кеша.'
].join('\n');
function sample() {
  const slides=parsePatch(demo);
  const titles=['Очистка кеша сессий','Единицы времени','Тест на границе срока','Описание кеша'];
  const notes=[
    'Раньше истёкшие сессии оставались в памяти. Проверьте, что при точном совпадении времени сессия удаляется из кеша до выхода из функции.',
    'На вход приходят секунды, а часы возвращают миллисекунды. Проверьте места вызова, чтобы не выполнить пересчёт дважды.',
    'Тест проверяет результат функции и состояние кеша. Как зафиксировать время, чтобы проверить именно момент истечения сессии?',
    'Срок жизни проверяется при обращении. Фоновая очистка просроченных сессий не предусмотрена.'
  ];
  return slides.map((slide,i)=>({...slide,title:titles[i],note:notes[i]}));
}
const embedded=JSON.parse($('data').textContent);
// Keep a pristine template with no patch, user input, or rendered code in it.
$('data').textContent='null';
const template=document.documentElement.cloneNode(true);
let slides=embedded||sample(), isDemo=!embedded, index=0, dirty=false;
const pad=n=>String(n).padStart(2,'0');
const kindOf=s=>({Added:'Добавление',Deleted:'Удаление',Modified:'Изменение',Binary:'Бинарный файл',Metadata:'Метаданные'})[s.kind]||s.kind;
const el=(tag,txt,cls='')=>{
  const node=document.createElement(tag);node.className=cls;node.textContent=txt;
  return node;
};
const nameOf=s=>s.file.split('/').at(-1)||s.file;
function counts(target,items) {
  const t=totals(items);
  target.append(el('span','+'+t.plus,'plus'),' ',el('span','−'+t.minus,'minus'));
}
function renderList() {
  $('summary').replaceChildren();
  const t=totals(slides);
  $('summary').append((isDemo?'Пример · ':'')+'Файлов '+t.files+' · Слайдов '+slides.length+'   ');
  counts($('summary'),slides);
  const list=$('list');list.replaceChildren();
  slides.forEach((s,i)=>{
    const li=el('li',''),btn=el('button','');
    btn.title=s.file+(s.line?':'+s.line:'');
    btn.append(el('span',pad(i+1),'idx'),el('strong',s.title||nameOf(s)),
      el('span',s.title?nameOf(s):kindOf(s)+(s.line?' · L'+s.line:''),'detail'));
    btn.onclick=()=>show(i);
    li.append(btn);list.append(li);
  });
}
function show(next) {
  if (next<0 || next>=slides.length) return;
  index=next;
  const s=slides[index];
  $('list').querySelector('[aria-current]')?.removeAttribute('aria-current');
  const current=$('list').children[index].firstElementChild;
  current.setAttribute('aria-current','step');
  if (current.offsetParent) {
    const list=$('list');
    const box=current.getBoundingClientRect(), bounds=list.getBoundingClientRect();
    if (box.left<bounds.left || box.right>bounds.right) list.scrollLeft+=box.left-bounds.left;
    if (box.top<bounds.top || box.bottom>bounds.bottom) list.scrollTop+=box.top-bounds.top;
  }
  $('title').textContent=s.title||nameOf(s);
  $('note').textContent=s.note||s.heading||'';
  $('note').hidden=!$('note').textContent;
  $('position').textContent='Слайд '+pad(index+1)+' / '+pad(slides.length);
  $('kind').textContent=kindOf(s);
  $('path').textContent=s.file+(s.line?':'+s.line:'');
  $('delta').replaceChildren();
  counts($('delta'),[s]);
  const code=$('code');
  code.replaceChildren();code.scrollTop=0;code.scrollLeft=0;
  for (const meta of s.meta||[]) code.append(el('div',meta,'line hunk'));
  if (s.range) code.append(el('div',s.range,'line hunk'));
  let offset=0;
  function chunk() {
    code.querySelector('button')?.remove();
    const frag=document.createDocumentFragment();
    for (const row of s.rows.slice(offset,offset+500)) {
      const cls=row.mark==='+'?'add':row.mark==='-'?'del':'';
      const line=el('div','','line '+cls);
      line.append(el('i',row.old??''),el('i',row.new??''),el('b',row.mark),el('span',row.text));
      frag.append(line);
    }
    offset+=500;
    if (offset<s.rows.length) {
      const more=el('button','Показать ещё строки. Осталось '+(s.rows.length-offset));
      more.onclick=chunk;frag.append(more);
    }
    code.append(frag);
  }
  chunk();
  $('prev').disabled=$('up').disabled=index===0;
  $('next').disabled=$('down').disabled=index===slides.length-1;
  $('progress').firstElementChild.style.width=(100*(index+1)/slides.length)+'%';
  $('status').textContent=dirty?'Изменения пока в памяти. Скачайте HTML, чтобы сохранить их.':isDemo?'Перетащите патч в окно для разбора':'Локальный разбор · Код остаётся в этой вкладке';
}
function move(step) {
  const to=index+step;
  if (!slides[to]) return;
  [slides[index],slides[to]]=[slides[to],slides[index]];
  dirty=true;renderList();show(to);
}
$('up').onclick=()=>move(-1);
$('down').onclick=()=>move(1);
$('prev').onclick=()=>show(index-1);
$('next').onclick=()=>show(index+1);
$('focus').onclick=()=>{
  const on=document.body.classList.toggle('focus');
  $('focus').textContent=on?'Выйти из показа':'Показ';
  show(index);
};
$('import').onclick=()=>{$('error').textContent='';$('inputDialog').showModal();};
$('choose').onclick=()=>$('file').click();
async function inputFile(file) {
  if (!file) return;
  if (!$('inputDialog').open) $('import').click();
  try {
    if (file.size>5*1024*1024) throw Error('Максимальный размер файла — 5 МиБ.');
    $('patch').value=await file.text();$('error').textContent='';
  } catch(e) { $('error').textContent=e.message; }
}
$('file').onchange=e=>{inputFile(e.target.files[0]);e.target.value='';};
$('apply').onclick=()=>{
  try {
    const result=parsePatch($('patch').value);
    slides=result;isDemo=false;dirty=false;
    renderList();show(0);$('patch').value='';$('inputDialog').close();
  } catch (e) { $('error').textContent=e.message; }
};
$('edit').onclick=()=>{
  $('caption').value=slides[index].title;
  $('caption').placeholder=nameOf(slides[index]);
  $('comment').value=slides[index].note;
  $('notes').showModal();$('caption').focus();
};
$('update').onclick=()=>{
  slides[index].title=$('caption').value.trim();slides[index].note=$('comment').value.trim();
  dirty=true;$('notes').close();renderList();show(index);
};
$('save').onclick=()=>$('confirm').showModal();
function download(blob,name) {
  const a=el('a','');a.href=URL.createObjectURL(blob);a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}
$('markdown').onclick=()=>{
  download(new Blob([reviewMarkdown(slides)],{type:'text/markdown;charset=utf-8'}),'review.md');
  $('confirm').close();
};
$('download').onclick=()=>{
  const copy=template.cloneNode(true);
  copy.querySelector('#data').textContent=JSON.stringify(slides).replace(/</g,'\\u003c');
  const blob=new Blob(['<!doctype html>\n',copy.outerHTML],{type:'text/html;charset=utf-8'});
  download(blob,'review.html');
  $('confirm').close();dirty=false;show(index);
};
document.querySelectorAll('.close').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{e.preventDefault();if (!document.querySelector('dialog[open]')) inputFile(e.dataTransfer.files[0]);};
document.onkeydown=e=>{
  if (e.altKey||e.ctrlKey||e.metaKey||document.querySelector('dialog[open]')) return;
  if (e.target===$('code') && $('code').scrollWidth>$('code').clientWidth && e.key.startsWith('Arrow')) return;
  if (e.key==='ArrowRight') show(index+1);
  if (e.key==='ArrowLeft') show(index-1);
  if (e.key.toLowerCase()==='e') $('edit').click();
  if (e.key.toLowerCase()==='f' || (e.key==='Escape' && document.body.classList.contains('focus'))) $('focus').click();
};
renderList();show(0);
