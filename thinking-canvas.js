export function createCanvas({root,rpc,action,getRoom,isTeacher}){
 let key='',drag=null,selected=new Set(),state=null;
 const el=(tag,t)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;return n};
 const button=(t,fn)=>{const b=el('button',t);b.type='button';b.onclick=action(fn);return b};
 const call=async(name,args)=>{await rpc(name,{p_room:getRoom(),...args});key=''};
 const clamp=v=>Math.max(0,Math.min(20000,Math.round(v)));
 function reset(){key='';drag=null;selected.clear();state=null;root.replaceChildren();root.hidden=true}
 function draw(data,canvas,allowed){
 if(!allowed){reset();return}root.hidden=false;
 const notes=data.notes.filter(n=>n.published),next=JSON.stringify([notes.map(n=>[n.id,n.body,n.category]),data.categories,canvas,isTeacher()]);
 if(drag||next===key)return;key=next;state=canvas;
 const scroll=root.querySelector('.canvas-scroll'),sx=scroll?.scrollLeft||0,sy=scroll?.scrollTop||0;
 root.replaceChildren();root.append(el('h2','思考キャンバス'),el('p','線やグループは考えの関係を示す仮の整理です。史実の確定を意味しません。'));
 const ids=new Set(notes.map(n=>n.id));selected=new Set([...selected].filter(id=>ids.has(id)));
 const pos=new Map(canvas.positions.map(p=>[p.note_id,p]));
 const used=new Set();for(const p of pos.values())used.add(Math.floor(p.x/260)+','+Math.floor(p.y/260));
 let slot=0;for(const n of notes)if(!pos.has(n.id)){while(used.has(slot%3+','+Math.floor(slot/3)))slot++;pos.set(n.id,{x:slot%3*260+16,y:Math.floor(slot/3)*260+16});slot++}
 const colors=new Map(data.categories.map(c=>[c.name,c.color]));
 const viewport=el('div');viewport.className='canvas-scroll';viewport.tabIndex=0;viewport.setAttribute('aria-label','思考キャンバスのスクロール領域');
 const stage=el('div');stage.className='canvas-stage';stage.style.width=Math.max(800,...[...pos.values()].map(p=>p.x+250))+'px';stage.style.height=Math.max(520,...[...pos.values()].map(p=>p.y+250))+'px';
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('class','canvas-lines');svg.setAttribute('aria-hidden','true');stage.append(svg);
 const cards=new Map();
 function lines(){svg.replaceChildren();for(const l of canvas.links){if(!cards.has(l.a)||!cards.has(l.b))continue;const a=pos.get(l.a),b=pos.get(l.b),x=a.x+110,y=a.y+100,u=b.x+110,v=b.y+100;const line=document.createElementNS(ns,'line');for(const [k,val] of Object.entries({x1:x,y1:y,x2:u,y2:v,stroke:l.kind==='対立'?'#a34d42':'#426c65','stroke-width':3,'stroke-dasharray':l.kind==='対立'?'8 5':'none'}))line.setAttribute(k,val);svg.append(line);const label=document.createElementNS(ns,'text');label.setAttribute('x',(x+u)/2);label.setAttribute('y',(y+v)/2-6);label.setAttribute('text-anchor','middle');label.textContent=l.kind;svg.append(label)}}
 for(const n of notes){const p=pos.get(n.id),card=el('section');card.className='canvas-note';card.style.left=p.x+'px';card.style.top=p.y+'px';const color=colors.get(n.category)||'#fae7a6';card.style.borderTopColor=/^#[0-9a-f]{6}$/i.test(color)?color:'#fae7a6';card.append(el('small',n.category+' ／ '+n.kind),el('p',n.body));cards.set(n.id,card);
 if(isTeacher()){const label=el('label','選択 '),check=el('input');check.type='checkbox';check.checked=selected.has(n.id);check.onchange=()=>{if(check.checked)selected.add(n.id);else selected.delete(n.id)};label.append(check);card.append(label);
 const handle=el('button','移動（ドラッグ）');handle.type='button';handle.className='canvas-handle';card.append(handle);
 handle.onpointerdown=e=>{if(e.button!==0||drag)return;drag={id:n.id,x:p.x,y:p.y,cx:e.clientX,cy:e.clientY,sx:viewport.scrollLeft,sy:viewport.scrollTop,room:getRoom()};handle.setPointerCapture(e.pointerId)};
 handle.onpointermove=e=>{if(drag?.id!==n.id)return;p.x=clamp(drag.x+e.clientX-drag.cx+viewport.scrollLeft-drag.sx);p.y=clamp(drag.y+e.clientY-drag.cy+viewport.scrollTop-drag.sy);card.style.left=p.x+'px';card.style.top=p.y+'px';lines()};
 const finish=action(async()=>{const d=drag;if(d?.id!==n.id)return;drag=null;if(d.room!==getRoom())return;try{await call('move_canvas_notes',{p_positions:[{note_id:n.id,x:p.x,y:p.y}]})}finally{key=''}});
 handle.onpointerup=finish;handle.onpointercancel=()=>{if(drag?.id===n.id){p.x=drag.x;p.y=drag.y;drag=null;key='';card.style.left=p.x+'px';card.style.top=p.y+'px';lines()}};
 card.append(button('座標を指定',async()=>{const x=prompt('横位置（0〜20000）',p.x);if(x===null)return;const y=prompt('縦位置（0〜20000）',p.y);if(y===null)return;if(!/^\d+$/.test(x)||!/^\d+$/.test(y)||+x>20000||+y>20000)throw Error('座標が不正です');await call('move_canvas_notes',{p_positions:[{note_id:n.id,x:+x,y:+y}]})}));
 }stage.append(card)}
 lines();viewport.append(stage);root.append(viewport);viewport.scrollLeft=sx;viewport.scrollTop=sy;
 if(!notes.length)root.append(el('p','公開された付箋はまだありません。'));
 if(isTeacher()){const tools=el('div');tools.className='canvas-tools';const kind=el('select');for(const k of ['関連','対立','原因・結果','問い・仮説'])kind.add(new Option(k,k));kind.setAttribute('aria-label','関係の種類');tools.append(kind,button('選択した2枚を接続',async()=>{const [a,b]=selected;if(selected.size!==2)throw Error('付箋を2枚選んでください');await call('add_canvas_link',{p_a:a,p_b:b,p_kind:kind.value})}),button('選択した付箋をグループ化',async()=>{if(selected.size<2||selected.size>100)throw Error('2〜100枚を選んでください');const title=prompt('グループ名');if(!title?.trim())return;await call('create_canvas_group',{p_title:title,p_notes:[...selected]})}));root.append(tools)}
 const names=new Map(notes.map(n=>[n.id,n.body]));
 for(const l of canvas.links){if(!ids.has(l.a)||!ids.has(l.b))continue;const p=el('p',names.get(l.a)+' ／ '+l.kind+' ／ '+names.get(l.b));if(isTeacher())p.append(button('接続を削除',()=>call('remove_canvas_link',{p_link:l.id})));root.append(p)}
 for(const g of canvas.groups){if(!g.notes.every(id=>ids.has(id)))continue;const section=el('section');section.className='canvas-group';section.append(el('h3',g.title));for(const id of g.notes)section.append(el('p',names.get(id)));if(g.inquiry)section.append(el('p','新たな問い：'+g.inquiry));if(isTeacher())section.append(button('名前・問いを編集',async()=>{const title=prompt('グループ名',g.title);if(title===null)return;const inquiry=prompt('新たな問い',g.inquiry||'');if(inquiry===null)return;await call('edit_canvas_group',{p_group:g.id,p_title:title,p_inquiry:inquiry})}),button('グループを解除',async()=>{if(confirm('グループを解除しますか？ 付箋は残ります。'))await call('remove_canvas_group',{p_group:g.id})}));root.append(section)}
 }
 return {draw,reset};
}
