import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './supabase-config.js';
const $=id=>document.getElementById(id);
let token='',room='',poll='',teacher=false,invite='',timer=null,busy=false,epoch=0;
const status=s=>$('status').textContent=s;
async function request(path,body,auth=false){const res=await fetch(SUPABASE_URL+path,{method:'POST',headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data=raw}if(!res.ok)throw Error(data?.message||data?.msg||'通信に失敗しました');return data;}
const rpc=(name,args)=>request('/rest/v1/rpc/'+name,args,true);
function action(fn){return async e=>{e?.preventDefault();if(busy)return;busy=true;try{await fn()}catch(err){status(err.message)}finally{busy=false}}}
function enter(){ document.body.classList.toggle('teacher-mode',teacher);$('screenTitle').textContent=teacher?'先生の授業管理':'みんなで予想しよう';$('vote').hidden=teacher; $('entry').hidden=true;$('logout').hidden=false;$('teacherPanel').hidden=!teacher; }
$('login').onsubmit=action(async()=>{const a=await request('/auth/v1/token?grant_type=password',{email:$('email').value,password:$('password').value});$('password').value='';token=a.access_token;teacher=true;enter();status('ログインしました。授業を作成してください。')});
$('join').onsubmit=action(async()=>{if(!token){const a=await request('/auth/v1/signup',{});token=a.access_token;}room=await rpc('join_classroom',{p_code:$('code').value.trim()});teacher=false;enter();status('参加しました。先生の問題を待っています。');start()});
$('create').onsubmit=action(async()=>{if(!room){const a=await rpc('create_classroom',{p_title:$('roomTitle').value});room=a.room_id;invite=new URL('classroom.html',location.href);invite.searchParams.set('join',a.join_code);$('invite').textContent=invite.href;$('copyInvite').hidden=false;}poll=await rpc('create_poll',{p_room:room,p_prompt:'新橋から神戸まで、汽車で何日かかるかな？',p_options:['1日以内','2〜3日','1週間くらい','2週間以上']});$('create').hidden=true;$('lessonHeading').textContent=$('roomTitle').value;status('授業を作成しました。');start()});
$('copyInvite').onclick=action(async()=>{await navigator.clipboard.writeText(invite.href);status('参加リンクをコピーしました。')});
function start(){clearInterval(timer);refresh();timer=setInterval(refresh,3000)}
let refreshing=false;
async function refresh(){if(refreshing||!room)return;refreshing=true;const e=epoch;try{if(!poll){const p=await rpc('list_room_polls',{p_room:room});if(e!==epoch||!p.length)return;poll=p[0].id}const d=await rpc('poll_results',{p_poll:poll});if(e!==epoch)return;render(d)}catch(err){if(e===epoch)status(err.message)}finally{refreshing=false}}
function render(d){$('teacherStats').hidden=!teacher;$('pollState').textContent=d.accepting?'回答受付中':d.published?'結果公開中':'回答締切';if(teacher){$('responseCount').textContent=(d.counts||[]).reduce((a,b)=>a+b,0)+'人';$('visibility').textContent=d.published?'公開済み':'未公開';$('project').disabled=!d.published;}$('pollPanel').hidden=false;$('prompt').textContent=d.prompt;$('controls').hidden=!teacher;$('publish').disabled=d.published;$('closePoll').disabled=!d.accepting;const choices=$('choices');if(!choices.children.length){d.options.forEach((o,i)=>{const label=document.createElement('label'),input=document.createElement('input');input.type='radio';input.name='choice';input.value=i+1;input.required=true;label.append(input,document.createTextNode(o));choices.append(label)})}const locked=d.my_choice!=null||!d.accepting;choices.querySelectorAll('input').forEach(i=>{i.disabled=locked;if(d.my_choice!=null)i.checked=Number(i.value)===d.my_choice});$('send').disabled=locked;$('mine').textContent=d.my_choice!=null?'あなたの予想：'+d.options[d.my_choice-1]:d.accepting?'':'回答は締め切られました。';renderResults(d);$('publish').onclick=action(async()=>{await rpc('set_poll_state',{p_poll:poll,p_accepting:false,p_published:true});await refresh()});$('closePoll').onclick=action(async()=>{await rpc('set_poll_state',{p_poll:poll,p_accepting:false,p_published:d.published});await refresh()})}
$('vote').onsubmit=action(async()=>{const choice=Number(new FormData($('vote')).get('choice'));if(!choice)return;await rpc('submit_vote',{p_poll:poll,p_choice:choice});const d=await rpc('poll_results',{p_poll:poll});render(d);status(d.my_choice===choice?'予想を送信しました。':'登録済みの予想を表示しています。')});
$('logout').onclick=action(async()=>{epoch++;clearInterval(timer);clearTimeout(revealTimer);try{if(token)await request('/auth/v1/logout',{},true)}finally{location.href='classroom.html'}});
const code=new URLSearchParams(location.search).get('join');if(code)$('code').value=code;

let resultKey='', revealTimer=null, revealing=false;
$('project').onclick=()=>{if(!teacher||$('project').disabled)return;document.body.classList.add('project-mode');$('exitProject').hidden=false;};$('exitProject').onclick=()=>{document.body.classList.remove('project-mode');$('exitProject').hidden=true;};
function renderResults(d){
 const results=$('results'), key=JSON.stringify([d.counts,d.published,teacher,d.my_choice]);
 if(key===resultKey)return;
 resultKey=key;clearTimeout(revealTimer);revealing=false;
 if(!d.counts){results.textContent='先生が結果を公開するまで待とう。';return}
 const show=()=>{revealing=false;results.replaceChildren();const total=d.counts.reduce((a,b)=>a+b,0);
 const h=document.createElement('h3');h.textContent=teacher?'回答 '+total+'人':'みんなの予想が集まったよ！ '+total+'人';results.append(h);
 d.options.forEach((o,i)=>{const card=document.createElement('section');card.className='result-card';card.style.setProperty('--delay',i*180+'ms');const p=document.createElement('h4');p.textContent=o+'：'+d.counts[i]+'人'+(d.my_choice===i+1?'（あなたの予想）':'');card.append(p);
 const track=document.createElement('div');track.className='result-track';const bar=document.createElement('div');bar.className='result-fill';bar.style.width=(total?d.counts[i]/total*100:0)+'%';track.append(bar);card.append(track);
 const dots=document.createElement('div');dots.className='result-dots';dots.setAttribute('aria-hidden','true');for(let j=0;j<Math.min(d.counts[i],40);j++){const dot=document.createElement('span');dot.className='person-mark';dots.append(dot)}if(d.counts[i]>40)dots.append(document.createTextNode(' ＋'+(d.counts[i]-40)+'人'));card.append(dots);results.append(card)});
 if(!teacher){const q=document.createElement('p');q.className='think-next';q.textContent=total===0?'まだ予想は集まっていないよ。':d.counts.filter(n=>n>0).length>1?'どうして予想が分かれたのかな？ 友だちの考えを聞いてみよう。':'同じ予想でも、理由は同じかな？ 友だちの考えを聞いてみよう。';results.append(q)}};
 if(teacher||matchMedia('(prefers-reduced-motion: reduce)').matches){show();return}
 revealing=true;let n=3;const tick=()=>{results.replaceChildren();const h=document.createElement('h3');h.textContent='みんなはどう予想したかな？';const count=document.createElement('p');count.className='reveal-count';count.textContent=String(n);const skip=document.createElement('button');skip.textContent='すぐに結果を見る';skip.onclick=()=>{clearTimeout(revealTimer);show()};results.append(h,count,skip);revealTimer=setTimeout(()=>{if(--n>0)tick();else show()},1000)};tick();
}
