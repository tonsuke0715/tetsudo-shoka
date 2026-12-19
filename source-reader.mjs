import {readableSources,references,demoSource} from './source-reader-core.mjs';
const $=id=>document.getElementById(id);
let sources=[],active=null,selected=new Set();
function el(tag,text){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;}
function refresh(){
 const refs=active?references(active,selected):[];
 $('count').textContent=refs.length+'箇所を選択中';
 $('selection').replaceChildren(...refs.map(r=>{const p=active.segments.find(p=>p.id===r.segmentId);return el('li',p.position+'：'+p.text);}));
 $('clear').disabled=!refs.length;
}
function show(s){
 active=s;selected=new Set();$('reader').hidden=!s;$('segments').replaceChildren();$('origin').hidden=true;$('origin').removeAttribute('href');
 if(!s){refresh();return;}
 $('title').textContent=s.title;$('meta').textContent=[s.id,'第'+s.version+'版',s.date??'年代なし・未確定',s.creator,s.provider].join(' ／ ');
 if(s!==demoSource){$('origin').href=s.url;$('origin').hidden=false;}
 for(const p of s.segments){
  const label=el('label');label.className='segment';const check=el('input');check.type='checkbox';
  const span=el('span');span.append(el('small',p.position+' ／ '+p.kind),el('span',p.text));label.append(check,span);
  check.addEventListener('change',()=>{if(check.checked)selected.add(p.id);else selected.delete(p.id);refresh();});$('segments').append(label);
 }
 refresh();
}
async function load(){
 $('source').disabled=true;$('demo').disabled=true;$('retry').hidden=true;$('status').textContent='資料を読み込んでいます…';$('source').replaceChildren(new Option('資料を選んでください',''));show(null);sources=[];
 try{const r=await fetch('./data/sources.json',{cache:'no-store'});if(!r.ok)throw Error('取得失敗');sources=readableSources(await r.json());$('source').append(...sources.map(s=>new Option(s.title,s.id)));$('source').disabled=!sources.length;$('status').textContent=sources.length?sources.length+'件の公開承認済み資料があります。':'現在、公開承認済みの資料はありません。';}
 catch(e){$('status').textContent='資料を読み込めませんでした。';$('retry').hidden=false;}
 finally{$('demo').disabled=false;}
}
$('source').addEventListener('change',()=>show(sources.find(s=>s.id===$('source').value)||null));
$('demo').addEventListener('click',()=>{$('source').value='';show(demoSource);});
$('clear').addEventListener('click',()=>{selected.clear();for(const c of $('segments').querySelectorAll('input'))c.checked=false;refresh();});
$('retry').addEventListener('click',load);load();
