export function createAnalysis({root,rpc,action,getRoom,isTeacher}){
 let generation=0;
 const el=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n};
 function reset(){generation++;root.hidden=true;root.replaceChildren()}
 function show(){if(!isTeacher()){reset();return}if(!root.hidden)return;root.hidden=false;const b=el('button','学習記録を取得・更新');b.type='button';const out=el('div');root.append(el('h2','学習記録分析（教師専用）'),el('p','個人記録を含みます。児童への投影や無断共有はしないでください。'),b,out);
 b.onclick=action(async()=>{const g=generation,r=getRoom();out.replaceChildren(el('p','取得中'));try{const d=await rpc('read_learning_analysis',{p_room:r});if(g!==generation||r!==getRoom()||!isTeacher())return;render(out,d)}catch(e){if(g===generation)out.replaceChildren(el('p','取得できません：'+e.message));throw e}});
 }
 function render(out,d){
 out.replaceChildren();const records=d.records,initial=records.filter(r=>r.initial).length,final=records.filter(r=>r.final).length,paired=records.filter(r=>r.initial&&r.final).length;
 const metrics=[['参加アカウント',records.length],['初期記録',initial],['振り返り',final],['前後比較可能',paired],['初期のみ',initial-paired],['振り返りのみ',final-paired],['両方なし',records.length-initial-final+paired],['コメント（非公開含む）',d.comments.length]];
 for(const k of ['維持','修正','保留','初期記録なし'])metrics.push([k,records.filter(r=>r.final?.decision===k).length]);
 const grid=el('div');grid.className='analysis-metrics';for(const [k,v] of metrics){const p=el('div');p.className='metric';p.append(el('span',k),el('strong',String(v)));grid.append(p)}out.append(grid,el('p','提出数・判断区分は学習の質を示しません。番号は取得時の授業内連番で、永続的な児童IDではありません。'));
 const rows=[['資料ID','版','箇所ID','タイトル','位置','初期','付箋','コメント','振り返り']];for(const s of d.sources)rows.push([s.source,s.version,s.segment,s.title,s.position,s.initialCount,s.noteCount,s.commentCount,s.finalCount]);
 const table=el('table');for(const [i,row] of rows.entries()){const tr=el('tr');for(const v of row)tr.append(el(i?'td':'th',String(v)));table.append(tr)}const wrap=el('div');wrap.className='analysis-table';wrap.append(table);out.append(el('h3','資料参照件数（箇所別）'),wrap);
 const csv=el('button','集計CSVを保存');csv.type='button';csv.onclick=()=>{const quote=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'};const data=[['指標','件数'],...metrics,[],...rows].map(row=>row.map(quote).join(',')).join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF',data],{type:'text/csv;charset=utf-8'}));const a=el('a');a.href=url;a.download='learning-summary.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};out.append(csv,el('p','CSVは集計のみ。少人数の集計も取扱いに注意してください。'));
 out.append(el('h3','個人記録の前後比較'));for(const r of records){const details=el('details');details.append(el('summary','参加番号 '+r.number+' ／ '+(r.initial?'初期あり':'初期なし')+' ／ '+(r.final?r.final.decision:'振り返りなし')));for(const [title,obj,fields,refs] of [['初期',r.initial,['hypothesis','reason','uncertainty'],r.initialRefs],['振り返り',r.final,['current_thought','reason','influence','uncertainty'],r.finalRefs]]){details.append(el('h4',title));if(!obj){details.append(el('p','未提出'));continue}const labels={hypothesis:'考え',current_thought:'現在の考え',reason:'理由',influence:'参考になった考え',uncertainty:'疑問'};for(const f of fields)details.append(el('p',labels[f]+'：'+(obj[f]||'記録なし')));details.append(el('p','資料：'+refs.map(x=>x.segment_id+' 第'+x.source_version+'版').join('、')))}out.append(details)}
 out.append(el('h3','資料提示とコメントの時系列'));const events=[...d.sources.map(s=>({time:s.presentedAt,text:'資料提示：'+s.title+' ／ '+s.position+' ／ 理由：'+s.reason})),...d.comments.map(c=>({time:c.createdAt,text:'コメント投稿（'+(c.published&&c.targetPublished?'現在公開':'現在非公開')+'）：'+c.kind+' ／ '+c.body}))];for(const e of events.sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)))out.append(el('p',new Date(e.time).toLocaleString('ja-JP')+' '+e.text));out.append(el('p','投稿時刻は公開時刻ではありません。削除済み記録は含まれません。因果関係は判断できません。'));
 }
 return {show,reset};
}
