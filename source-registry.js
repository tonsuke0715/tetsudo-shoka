const $=id=>document.getElementById(id);
const labels={draft:'下書き',reviewed:'審査済み',published:'公開承認済み',retired:'廃止'};
let sources=[];
const norm=v=>String(v??'').normalize('NFKC').toLowerCase().trim();
function validate(d){
 if(d?.schemaVersion!==1||!Number.isInteger(d.revision)||d.revision<1||!Array.isArray(d.sources))throw Error('台帳形式が不正です');
 const ids=new Set();
 for(const s of d.sources){
  if(!s||typeof s.id!=='string'||!/^S\d{3}$/.test(s.id)||ids.has(s.id)||!['title','creator','provider','type','url','teacherNote','verification','rights'].every(k=>typeof s[k]==='string'&&s[k].trim())||!(s.date===null||typeof s.date==='string')||!Object.hasOwn(labels,s.status)||typeof s.studentVisible!=='boolean'||(s.studentVisible&&s.status!=='published')||!Array.isArray(s.segments))throw Error('資料形式が不正です');
  const u=new URL(s.url);if(u.protocol!=='https:'||u.username||u.password)throw Error('出典URLが不正です');ids.add(s.id);
 }
 return d.sources;
}
function node(tag,value){const n=document.createElement(tag);if(value!==undefined)n.textContent=value;return n;}
function render(){
 const query=norm($('search').value).split(/\s+/).filter(Boolean),type=$('type').value,state=$('state').value;
 const result=sources.filter(s=>(!type||s.type===type)&&(!state||s.status===state)&&query.every(q=>norm([s.id,s.title,s.creator,s.provider,s.date,s.type].join(' ')).includes(q)));
 const frag=document.createDocumentFragment();
 for(const s of result){
  const card=node('details'),summary=node('summary',s.id+' ｜ '+s.title);
  summary.append(node('small',[s.type,s.date??'年代未確定',s.provider,labels[s.status]].join(' ／ ')));card.append(summary);
  const dl=node('dl');
  for(const [k,v] of [['作成者',s.creator],['年代・日付',s.date??'未確定'],['所蔵・公開機関',s.provider],['確認状況',s.verification],['利用条件',s.rights],['児童向け表示',s.studentVisible?'有効':'無効'],['着目箇所',s.segments.length+'件'],['教材研究メモ',s.teacherNote]])dl.append(node('dt',k),node('dd',v));
  const a=node('a','出典を開く（別タブ）');a.href=s.url;a.target='_blank';a.rel='noopener noreferrer';card.append(dl,a);frag.append(card);
 }
 $('records').replaceChildren(frag);$('status').textContent=result.length+'件の資料'+(result.length?'':'（該当なし）');
}
async function load(){
 for(const id of ['search','type','state'])$(id).disabled=true;
 $('retry').hidden=true;$('records').replaceChildren();$('status').textContent='読み込み中…';for(const id of ['total','draft','published'])$(id).textContent='―';
 try{
  const response=await fetch('./data/sources.json',{cache:'no-store'});if(!response.ok)throw Error('取得失敗');
  sources=validate(await response.json());
  $('total').textContent=sources.length;$('draft').textContent=sources.filter(s=>s.status==='draft').length;$('published').textContent=sources.filter(s=>s.status==='published'&&s.studentVisible).length;
  $('type').replaceChildren(new Option('すべて',''),...Array.from(new Set(sources.map(s=>s.type))).sort().map(t=>new Option(t,t)));
  for(const id of ['search','type','state'])$(id).disabled=false;render();
 }catch(e){sources=[];$('records').replaceChildren();$('status').textContent='資料台帳を読み込めませんでした。再読み込みしてください。';$('retry').hidden=false;}
}
$('search').addEventListener('input',render);$('type').addEventListener('change',render);$('state').addEventListener('change',render);$('retry').addEventListener('click',load);load();
