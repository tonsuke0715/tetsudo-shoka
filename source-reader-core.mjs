export function readableSources(data){
 if(data?.schemaVersion!==1||!Array.isArray(data.sources))throw Error('台帳形式が不正です');
 const ids=new Set();
 for(const s of data.sources){
  if(!s||!/^S\d{3}$/.test(s.id)||ids.has(s.id)||!['draft','reviewed','published','retired'].includes(s.status)||typeof s.studentVisible!=='boolean'||(s.studentVisible&&s.status!=='published'))throw Error('公開設定が不正です');
  ids.add(s.id);
 }
 return data.sources.filter(s=>s.status==='published'&&s.studentVisible).map(s=>{
  if(!['title','provider','creator','type','url'].every(k=>typeof s[k]==='string'&&s[k].trim())||!Number.isInteger(s.version)||s.version<1||!Array.isArray(s.segments)||!s.segments.length)throw Error('公開資料形式が不正です');
  const url=new URL(s.url);if(url.protocol!=='https:'||url.username||url.password)throw Error('出典URLが不正です');
  const seen=new Set();
  for(const p of s.segments){
   if(!p||typeof p.id!=='string'||!p.id.startsWith(s.id+'-')||seen.has(p.id)||!['原文','翻刻','要約'].includes(p.kind)||!['position','text'].every(k=>typeof p[k]==='string'&&p[k].trim()))throw Error('着目箇所が不正です');
   seen.add(p.id);
  }
  return s;
 });
}
export function references(source,selected){
 return source.segments.filter(p=>selected.has(p.id)).map(p=>({sourceId:source.id,sourceVersion:source.version,segmentId:p.id}));
}
export const demoSource={id:'DEMO',version:1,title:'架空の町の橋について',date:null,provider:'操作検査用・架空資料',creator:'開発用サンプル',type:'架空資料',segments:[
{id:'DEMO-P001',kind:'架空',position:'第1段落',text:'ある架空の町では、川の向こう側に市場があります。'},
{id:'DEMO-P002',kind:'架空',position:'第2段落',text:'町の人々は、新しい橋を造る場所について話し合いました。'},
{id:'DEMO-P003',kind:'架空',position:'第3段落',text:'橋の場所について、いくつかの異なる意見が出ました。'}]};
