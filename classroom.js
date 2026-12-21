import {createAnalysis} from './learning-analysis.js';
import {createCanvas} from './thinking-canvas.js';
import {SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY} from './supabase-config.js';
const $=id=>document.getElementById(id);
let token='',room='',poll='',teacher=false,invite='',timer=null,busy=false,epoch=0;
const status=s=>$('status').textContent=s;
const SESSION_KEY='shoka-classroom-session-v1';
let refreshToken='',expiresAt=0,refreshingAuth=null,participantCode='',signingOut=false;
function storeSession(){if(teacher||!refreshToken)return;try{sessionStorage.setItem(SESSION_KEY,JSON.stringify({token,refreshToken,expiresAt,code:participantCode}))}catch{status('このブラウザでは再接続情報を保存できません。')}}
function clearSession(){try{sessionStorage.removeItem(SESSION_KEY)}catch{}}
function acceptSession(a){if(!a.access_token||!a.refresh_token)throw Error('認証情報を取得できませんでした。');token=a.access_token;refreshToken=a.refresh_token;expiresAt=Date.now()+Number(a.expires_in||3600)*1000;storeSession()}
async function rawRequest(path,body,auth=false){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),15000);
 try{const res=await fetch(SUPABASE_URL+path,{method:'POST',signal:controller.signal,headers:{apikey:SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});const raw=await res.text();let data;try{data=JSON.parse(raw)}catch{data=raw}if(!res.ok){const e=Error(data?.message||data?.msg||'通信に失敗しました');e.status=res.status;throw e}return data}
 catch(e){if(e.name==='AbortError')throw Error('通信がタイムアウトしました。保存結果を確認してから再操作してください。');throw e}finally{clearTimeout(timeout)}
}
async function ensureAuth(){if(signingOut)throw Error('ログアウト中です。');if(token&&Date.now()<expiresAt-60000)return;if(!refreshToken)throw Error('認証情報がありません。');if(!refreshingAuth){refreshingAuth=(async()=>{const a=await rawRequest('/auth/v1/token?grant_type=refresh_token',{refresh_token:refreshToken});if(signingOut)throw Error('ログアウト中です。');acceptSession(a)})().finally(()=>{refreshingAuth=null})}await refreshingAuth}
async function request(path,body,auth=false){if(auth)await ensureAuth();return rawRequest(path,body,auth)}
const rpc=(name,args)=>request('/rest/v1/rpc/'+name,args,true);
function action(fn){return async e=>{e?.preventDefault();if(busy)return;busy=true;try{await fn()}catch(err){status(err.message)}finally{busy=false;if(room){refresh();refreshBoard()}}}}
function enter(){ document.body.classList.toggle('teacher-mode',teacher);$('screenTitle').textContent=teacher?'先生の授業管理':'みんなで予想しよう';$('vote').hidden=teacher; $('entry').hidden=true;$('logout').hidden=false;$('teacherPanel').hidden=!teacher; }
$('login').onsubmit=action(async()=>{const a=await request('/auth/v1/token?grant_type=password',{email:$('email').value,password:$('password').value});$('password').value='';teacher=true;clearSession();acceptSession(a);enter();await loadRooms();status('授業を選ぶか、新しく作成してください。')});
$('join').onsubmit=action(async()=>{if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test($('code').value.trim()))throw Error('参加コードを確認してください。');teacher=false;participantCode=$('code').value.trim();if(!token&&!refreshToken){const a=await request('/auth/v1/signup',{});acceptSession(a);}room=await rpc('join_classroom',{p_code:participantCode});storeSession();enter();status('参加しました。先生の問題を待っています。');start()});
$('lessonMode').onchange=async()=>{const mode=$('lessonMode').value,sel=$('createTopic');$('createTopicLabel').hidden=mode!=='history';sel.disabled=true;sel.required=mode==='history';$('modeStatus').textContent='';if(mode!=='history')return;try{const res=await fetch('data/tokaido-curriculum-integrated-draft.json');if(!res.ok)throw Error('課題台帳を取得できません');const d=await res.json();if(!Array.isArray(d.records)||d.records.length!==66||!d.records.every((r,i)=>r.id==='T'+String(i+1).padStart(3,'0')&&typeof r.questionCandidate==='string'))throw Error('課題台帳が不正です');sel.replaceChildren(new Option('選択してください',''),...d.records.map(r=>new Option('第'+r.verse+'番：'+r.questionCandidate,r.id)),new Option('発展：新橋停車場','T001-shinbashi'),new Option('発展：高輪築堤','T002-takanawa'));sel.disabled=$('lessonMode').value!=='history';if(!sel.disabled)$('modeStatus').textContent='研究中の課題です。成人の模擬授業専用。';}catch(e){$('modeStatus').textContent=e.message;}};
$('create').onsubmit=action(async()=>{if(room)throw Error('既存の授業を閉じてください');const mode=$('lessonMode').value,topic=mode==='history'?$('createTopic').value:null;if(mode==='history'&&($('createTopic').disabled||!topic))throw Error('探究課題を選択してください');const a=await rpc('create_classroom_with_mode',{p_title:$('roomTitle').value,p_class:$('className').value,p_subject:$('subjectName').value,p_mode:mode,p_topic:topic,p_minutes:Number($('lessonMinutes').value)});epoch++;room=a.room_id;poll=a.poll_id||'';resultKey='';$('choices').replaceChildren();$('results').replaceChildren();$('pollPanel').hidden=true;invite=new URL('classroom.html',location.href);invite.searchParams.set('join',a.join_code);$('invite').textContent=invite.href;$('copyInvite').hidden=false;$('showQR').hidden=false;$('endRoom').hidden=false;$('create').hidden=true;$('roomListPanel').hidden=true;$('backRooms').hidden=false;$('lessonHeading').textContent=$('roomTitle').value;status('授業を作成しました。');start()});
$('copyInvite').onclick=action(async()=>{await navigator.clipboard.writeText(invite.href);status('参加リンクをコピーしました。')});
function start(){clearInterval(timer);refresh();refreshBoard();timer=setInterval(()=>{refresh();refreshBoard()},3000)}
let lessonMeta=null,lessonMetaEpoch=-1,topicCatalog=null,seededEpoch=-1;
async function restoreLesson(e,current){
 if(lessonMetaEpoch===e)return lessonMeta;
 const m=await rpc('read_lesson_mode',{p_room:current});
 if(!m||!['travel','history','free'].includes(m.mode))throw Error('授業設定が不正です');
 let topic=null;
 if(m.mode==='history'){
 if(!topicCatalog){const res=await fetch('data/tokaido-curriculum-integrated-draft.json');if(!res.ok)throw Error('課題台帳を取得できません');const d=await res.json();if(!Array.isArray(d.records)||d.records.length!==66||!d.records.every((r,i)=>r.id==='T'+String(i+1).padStart(3,'0')&&typeof r.questionCandidate==='string'))throw Error('課題台帳が不正です');topicCatalog=new Map(d.records.map(r=>[r.id,{label:'第'+r.verse+'番：'+r.questionCandidate,prompt:r.questionCandidate}]));topicCatalog.set('T001-shinbashi',{label:'新橋停車場',prompt:'なぜ新橋が最初の鉄道の出発駅に選ばれたのだろう。'});topicCatalog.set('T002-takanawa',{label:'高輪築堤',prompt:'なぜ高輪では海の上に鉄道を造ったのだろう。'});}
 topic=topicCatalog.get(m.topic);if(!topic)throw Error('探究課題が見つかりません');
 }
 if(epoch!==e||room!==current)return null;
 if(lessonMetaEpoch===e)return lessonMeta;
 lessonMeta={...m,topicDetail:topic};lessonMetaEpoch=e;document.body.classList.toggle('tokaido-history',m.mode==='history');
 $('screenTitle').textContent=teacher?'先生の授業管理':m.mode==='history'?'歴史を探究しよう':m.mode==='free'?'みんなで探究しよう':'みんなで予想しよう';
 $('lessonModeInfo').textContent=({travel:'鉄道旅行型',history:'歴史探究型',free:'自由設定型'})[m.mode]+' ／ '+m.minutes+'分'+(topic?' ／ '+(teacher?topic.label:'先生の課題提示を待とう'):'');
 if(m.mode!=='travel')$('pollPanel').hidden=true;
 $('historyLoad').hidden=m.mode==='history';$('historyTopic').hidden=m.mode==='history';$('historyApply').hidden=m.mode==='history';$('historyDetail').hidden=m.mode==='history';$('t001Preset').hidden=m.mode==='history'&&m.topic!=='T001-shinbashi';
 const info=$('lessonModeInfo');const previous=$('historyMaterialPanel');if(previous)previous.remove();
 if(m.mode==='history'&&teacher){
 const panel=document.createElement('section');panel.id='historyMaterialPanel';const h=document.createElement('h2'),p=document.createElement('p');h.textContent='地域別教材（教師用）';p.textContent='教材台帳を読み込んでいます。';panel.append(h,p);info.after(panel);
 fetch('data/history-lesson-materials.json').then(r=>{if(!r.ok)throw Error('教材台帳を取得できません');return r.json()}).then(d=>{
 if(epoch!==e||room!==current||!panel.isConnected||!teacher)return;
 const entry=Array.isArray(d.entries)?d.entries.find(x=>x.id===m.topic):null;
 if(!entry){p.textContent='対応教材は準備中です。';return;}
 p.textContent=entry.title+'：史料審査中。児童向け公開不可。';
 lessonMeta.relatedSourceIds=Array.isArray(entry.sourceIds)?entry.sourceIds.filter(x=>typeof x==='string'&&/^S[0-9]+$/.test(x)):[];
 candidateKey='';
 const registry=document.createElement('a');registry.href='source-registry.html';registry.target='_blank';registry.rel='noopener noreferrer';registry.textContent='歴史資料台帳を確認する（教師用）';panel.append(registry);
 const ids=document.createElement('p');ids.textContent='関連資料候補：'+(lessonMeta.relatedSourceIds.join('、')||'未登録')+'。候補の登録だけでは児童に提示されません。';panel.append(ids);

 if(entry.id==='T001-shinbashi'&&entry.preview==='shimbashi-original-map-preview.html'){const link=document.createElement('a');link.href='shimbashi-original-map-preview.html';link.target='_blank';link.rel='noopener noreferrer';link.textContent='旧地図試作を開く（教師確認用）';panel.append(link);}
 if(entry.id==='T003'&&entry.preview==='shinagawa-daiba-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='品川台場の探究教材を開く（成人模擬授業用）';panel.append(link);}
 if(entry.id==='T004'&&entry.preview==='kawasaki-daishi-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='川崎の探究教材を開く（成人模擬授業用）';panel.append(link);}
if(entry.id==='T005'&&entry.preview==='yokohama-port-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='横浜港の探究教材を開く（成人模擬授業用）';panel.append(link);}
if(entry.id==='T006'&&entry.preview==='kamakura-bakufu-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='鎌倉の探究教材を開く（成人模擬授業用）';panel.append(link);}
if(entry.id==='T007'&&entry.preview==='kamakura-legend-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='鎌倉の伝承を考える教材を開く（成人模擬授業用）';panel.append(link);}
if(entry.id==='T008'&&entry.preview==='kamakura-heritage-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='鎌倉幕府跡と歴史の保存（成人模擬授業用）';panel.append(link);}
if(entry.id==='T009'&&entry.preview==='kamakura-temples-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='鎌倉の寺院と武家社会（成人模擬授業用）';panel.append(link);}
if(entry.id==='T010'&&entry.preview==='yokosuka-arsenal-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='横須賀と日本の近代化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T011'&&entry.preview==='oiso-seaside-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='大磯海水浴場と暮らし（成人模擬授業用）';panel.append(link);}
if(entry.id==='T012'&&entry.preview==='hakone-route-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='箱根の地形と交通路（成人模擬授業用）';panel.append(link);}
if(entry.id==='T013'&&entry.preview==='yamakita-engineering-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='山北・小山と鉄道建設技術（成人模擬授業用）';panel.append(link);}
if(entry.id==='T014'&&entry.preview==='fuji-gotemba-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='富士山と御殿場の暮らし（成人模擬授業用）';panel.append(link);}
if(entry.id==='T015'&&entry.preview==='fuji-survey-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='富士山の高さと測量技術（成人模擬授業用）';panel.append(link);}
if(entry.id==='T016'&&entry.preview==='mishima-railway-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='三島の鉄道誘致と地域社会（成人模擬授業用）';panel.append(link);}
if(entry.id==='T017'&&entry.preview==='numazu-coast-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='沼津の海岸と桃栽培（成人模擬授業用）';panel.append(link);}
if(entry.id==='T018'&&entry.preview==='fujikawa-history-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='富士川の戦いと歴史的事実（成人模擬授業用）';panel.append(link);}
if(entry.id==='T019'&&entry.preview==='okitsu-industry-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='興津の名産品と地域の産業（成人模擬授業用）';panel.append(link);}
if(entry.id==='T019'){const ext=d.entries.find(x=>x.id==='T019-EX01'&&x.preview==='shizuoka-tea-preview.html');if(ext){const link=document.createElement('a');link.href=ext.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='発展教材：静岡の茶畑（成人模擬授業用）';panel.append(link);}}
if(entry.id==='T020'&&entry.preview==='miho-heritage-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='三保松原と日本の文化遺産（成人模擬授業用）';panel.append(link);}
if(entry.id==='T021'&&entry.preview==='shizuoka-city-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='静岡の城下町と交通の発達（成人模擬授業用）';panel.append(link);}
if(entry.id==='T022'&&entry.preview==='yaizu-legend-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='草薙剣と焼津の地名に残る伝承（成人模擬授業用）';panel.append(link);}
if(entry.id==='T023'&&entry.preview==='oigawa-modernization-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='大井川と交通の近代化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T024'&&entry.preview==='sayononakayama-travel-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='小夜の中山と鉄道による旅の変化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T025'&&entry.preview==='tenryu-river-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='天竜川と人々の暮らし（成人模擬授業用）';panel.append(link);}
if(entry.id==='T026'&&entry.preview==='suwa-omiwatari-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='諏訪湖の御神渡りと人々の暮らし（成人模擬授業用）';panel.append(link);}
if(entry.id==='T027'&&entry.preview==='hamamatsu-industry-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='浜松の楽器産業と近代工業の発展（成人模擬授業用）';panel.append(link);}
if(entry.id==='T028'&&entry.preview==='hamana-bridge-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='浜名湖と鉄道橋の建設（成人模擬授業用）';panel.append(link);}
if(entry.id==='T029'&&entry.preview==='hamana-lake-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='浜名湖の形成と人々の暮らし（成人模擬授業用）';panel.append(link);}
if(entry.id==='T030'&&entry.preview==='toyokawa-railway-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='豊川稲荷と参詣鉄道の発展（成人模擬授業用）';panel.append(link);}
if(entry.id==='T031'&&entry.preview==='okazaki-ieyasu-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='徳川家康と江戸幕府の成立（成人模擬授業用）';panel.append(link);}
if(entry.id==='T032'&&entry.preview==='arimatsu-shibori-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='鳴海絞りと街道が育てた地域産業（成人模擬授業用）';panel.append(link);}
if(entry.id==='T033'&&entry.preview==='atsuta-national-view-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='熱田神宮と明治時代の国家観（成人模擬授業用）';panel.append(link);}
if(entry.id==='T034'&&entry.preview==='nobi-earthquake-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='濃尾地震と近代日本の防災（成人模擬授業用）';panel.append(link);}
if(entry.id==='T035'&&entry.preview==='yoro-legend-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='養老の滝の伝承と社会の価値観（成人模擬授業用）';panel.append(link);}
if(entry.id==='T036'&&entry.preview==='sekigahara-government-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='関ヶ原の戦いと江戸幕府の成立（成人模擬授業用）';panel.append(link);}
if(entry.id==='T037'&&entry.preview==='maibara-transport-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='琵琶湖と米原の交通網の発達（成人模擬授業用）';panel.append(link);}
if(entry.id==='T038'&&entry.preview==='hikone-kusatsu-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='彦根・草津と江戸時代の都市の役割（成人模擬授業用）';panel.append(link);}
if(entry.id==='T039'&&entry.preview==='omi-eight-views-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='近江八景と鉄道旅行の発達（成人模擬授業用）';panel.append(link);}
if(entry.id==='T040'&&entry.preview==='ishiyama-murasaki-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='石山寺と紫式部、日本の文学文化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T041'&&entry.preview==='awazu-yoshinaka-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='木曽義仲と武士の政治の成立（成人模擬授業用）';panel.append(link);}
if(entry.id==='T042'&&entry.preview==='biwako-water-transport-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='琵琶湖の水運と地域経済（成人模擬授業用）';panel.append(link);}
if(entry.id==='T043'&&entry.preview==='biwako-faith-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='琵琶湖と人々の信仰・地域文化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T044'&&entry.preview==='otsu-capital-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='近江大津宮と古代日本の都（成人模擬授業用）';panel.append(link);}
if(entry.id==='T045'&&entry.preview==='yamashina-ako-memory-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='大石良雄と赤穂事件の歴史認識（成人模擬授業用）';panel.append(link);}
if(entry.id==='T046'&&entry.preview==='kyoto-station-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='京都駅と近代都市の発展（成人模擬授業用）';panel.append(link);}
if(entry.id==='T047'&&entry.preview==='heian-capital-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='桓武天皇と平安京への遷都（成人模擬授業用）';panel.append(link);}
if(entry.id==='T048'&&entry.preview==='kyoto-basin-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='京都の地形と都市の発展（成人模擬授業用）';panel.append(link);}
if(entry.id==='T049'&&entry.preview==='kyoto-temples-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='京都の寺社と地域社会の形成（成人模擬授業用）';panel.append(link);}
if(entry.id==='T050'&&entry.preview==='kyoto-tourism-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='京都の文化財と観光の形成（成人模擬授業用）';panel.append(link);}
if(entry.id==='T051'&&entry.preview==='biwako-canal-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='琵琶湖疏水と明治時代の京都の近代化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T052'&&entry.preview==='nishijin-yuzen-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='西陣織・京友禅と伝統産業の近代化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T053'&&entry.preview==='kyoto-products-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='京都の特産品と地域経済（成人模擬授業用）';panel.append(link);}
if(entry.id==='T054'&&entry.preview==='yamazaki-geography-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='山崎の地形と交通・政治（成人模擬授業用）';panel.append(link);}
if(entry.id==='T055'&&entry.preview==='yodogawa-transport-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='淀川の舟運と鉄道交通の近代化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T056'&&entry.preview==='osaka-station-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='大阪駅の立地と近代都市の発展（成人模擬授業用）';panel.append(link);}
if(entry.id==='T057'&&entry.preview==='osaka-commerce-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='大阪の商業都市としての発展と大阪城の役割（成人模擬授業用）';panel.append(link);}
if(entry.id==='T058'&&entry.preview==='osaka-port-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='難波津から大阪港へ（成人模擬授業用）';panel.append(link);}
if(entry.id==='T059'&&entry.preview==='shitennoji-buddhism-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='四天王寺と日本における仏教の受容（成人模擬授業用）';panel.append(link);}
if(entry.id==='T060'&&entry.preview==='kanzaki-landuse-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='菜種畑と神崎川（成人模擬授業用）';panel.append(link);}
if(entry.id==='T061'&&entry.preview==='ikeda-itami-industry-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='池田・伊丹の酒造業（成人模擬授業用）';panel.append(link);}
if(entry.id==='T062'&&entry.preview==='kobe-port-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='神戸港の開港と国際貿易（成人模擬授業用）';panel.append(link);}
if(entry.id==='T063'&&entry.preview==='kobe-landscape-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='和田岬・布引の滝から考える地形と都市形成（成人模擬授業用）';panel.append(link);}
if(entry.id==='T064'&&entry.preview==='kusunoki-memory-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='楠木正成と歴史的人物の評価（成人模擬授業用）';panel.append(link);}
if(entry.id==='T065'&&entry.preview==='railway-benefits-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='鉄道の恩恵と負担から考える日本の近代化（成人模擬授業用）';panel.append(link);}
if(entry.id==='T066'&&entry.preview==='national-rail-network-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='全国鉄道網の形成と地域間の相互依存（成人模擬授業用）';panel.append(link);}
if(entry.id==='T002-takanawa'&&entry.preview==='takanawa-inquiry-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='高輪築堤（成人模擬授業用）';panel.append(link);}
if(entry.id==='T002'&&entry.preview==='ako-memory-inquiry-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='赤穂事件はなぜ語り継がれたか（成人模擬授業用）';panel.append(link);}
if(entry.id==='T001'&&entry.preview==='first-railway-inquiry-preview.html'){const link=document.createElement('a');link.href=entry.preview;link.target='_blank';link.rel='noopener noreferrer';link.textContent='汽車による移動は何を変えたか（成人模擬授業用）';panel.append(link);}
if(entry.note){const note=document.createElement('p');note.textContent=entry.note;panel.append(note);}
 const guide=document.createElement('details'),summary=document.createElement('summary'),body=document.createElement('div');summary.textContent='授業進行案（教師用・暫定）';guide.append(summary,body);panel.append(guide);body.textContent='読み込み中';
 fetch('data/history-lesson-plans.json').then(r=>{if(!r.ok)throw Error('指導案取得失敗');return r.json()}).then(d=>{
 if(epoch!==e||room!==current||!guide.isConnected||!teacher)return;
 const plan=d.plans.find(x=>x.id===m.topic);if(!plan)throw Error('指導案未登録');
 body.replaceChildren();
 const add=(label,value)=>{const p=document.createElement('p');p.textContent=label+'：'+value;body.append(p);};
 add('確認状況',plan.specific?'地域別暫定案':'共通骨格のみ');add('目標',plan.goal);add('中心発問',topic.prompt);
 let elapsed=0;for(const phase of d.phases){const end=elapsed+phase.minutes;add(elapsed+'〜'+end+'分 '+phase.title,phase.action);elapsed=end;}
 if(m.minutes!==45)add('時間調整','45分の基本案です。'+m.minutes+'分授業への配分は教師が調整してください。');
 add('資料提示順',plan.sourceOrder.join(' → ')||'未設計');add('予想される反応',plan.responses.join(' ／ ')||'未設計');add('評価の観点',d.evaluation.join(' ／ '));add('注意',plan.note);
 }).catch(()=>{if(epoch===e&&guide.isConnected)body.textContent='指導案を取得できません。';});

 }).catch(()=>{if(epoch===e&&panel.isConnected)p.textContent='教材台帳を取得できません。';});
 }

 return lessonMeta;
}
let refreshing=false;
async function refresh(){if(refreshing||busy||!room)return;refreshing=true;const e=epoch;try{const meta=await restoreLesson(e,room);if(!meta||e!==epoch||meta.mode!=='travel')return;if(!poll){const p=await rpc('list_room_polls',{p_room:room});if(e!==epoch||!p.length)return;poll=p[0].id}const d=await rpc('poll_results',{p_poll:poll});if(e!==epoch)return;render(d)}catch(err){if(e===epoch){status(err.message);if(!teacher){$('send').disabled=true;}}}finally{refreshing=false}}
function render(d){$('teacherStats').hidden=!teacher;$('pollState').textContent=d.accepting?'回答受付中':d.published?'結果公開中':'回答締切';if(teacher){$('responseCount').textContent=(d.counts||[]).reduce((a,b)=>a+b,0)+'人';$('visibility').textContent=d.published?'公開済み':'未公開';$('project').disabled=!d.published;}$('pollPanel').hidden=false;$('prompt').textContent=d.prompt;$('controls').hidden=!teacher;$('publish').disabled=d.published;$('closePoll').disabled=!d.accepting;const choices=$('choices');if(!choices.children.length){d.options.forEach((o,i)=>{const label=document.createElement('label'),input=document.createElement('input');input.type='radio';input.name='choice';input.value=i+1;input.required=true;label.append(input,document.createTextNode(o));choices.append(label)})}const locked=d.my_choice!=null||!d.accepting;choices.querySelectorAll('input').forEach(i=>{i.disabled=locked;if(d.my_choice!=null)i.checked=Number(i.value)===d.my_choice});$('send').disabled=locked;$('mine').textContent=d.my_choice!=null?'あなたの予想：'+d.options[d.my_choice-1]:d.accepting?'':'回答は締め切られました。';renderResults(d);$('publish').onclick=action(async()=>{await rpc('set_poll_state',{p_poll:poll,p_accepting:false,p_published:true});await refresh()});$('closePoll').onclick=action(async()=>{await rpc('set_poll_state',{p_poll:poll,p_accepting:false,p_published:d.published});await refresh()})}
$('vote').onsubmit=action(async()=>{const choice=Number(new FormData($('vote')).get('choice'));if(!choice)return;await rpc('submit_vote',{p_poll:poll,p_choice:choice});const d=await rpc('poll_results',{p_poll:poll});render(d);status(d.my_choice===choice?'予想を送信しました。':'登録済みの予想を表示しています。')});
$('logout').onclick=action(async()=>{epoch++;clearInterval(timer);clearTimeout(revealTimer);signingOut=true;clearSession();try{if(token)await rawRequest('/auth/v1/logout',{},true)}finally{token='';refreshToken='';location.href='classroom.html'}});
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

let rooms=[];
function makeButton(label,fn){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=action(fn);return b}
async function loadRooms(){rooms=await rpc('list_my_classrooms',{});$('roomListPanel').hidden=false;for(const [id,key,list] of [['classFilter','class_name','knownClasses'],['subjectFilter','subject_name','knownSubjects']]){const sel=$(id),old=sel.value;sel.replaceChildren(new Option('すべて',''));$(list).replaceChildren();for(const v of [...new Set(rooms.map(r=>r[key]))].sort()){sel.add(new Option(v,v));$(list).append(new Option(v,v))}sel.value=old;if(sel.selectedIndex<0)sel.selectedIndex=0}drawRooms()}
function drawRooms(){const out=$('roomList');out.replaceChildren();const filtered=rooms.filter(r=>(!$('classFilter').value||r.class_name===$('classFilter').value)&&(!$('subjectFilter').value||r.subject_name===$('subjectFilter').value)&&r.title.includes($('roomSearch').value));if(!filtered.length)out.textContent='該当する授業はありません。';for(const r of filtered){const card=document.createElement('section');card.className='result-card';const h=document.createElement('h3');h.textContent=r.title;const p=document.createElement('p');p.textContent=r.class_name+' ／ '+r.subject_name+'　回答 '+r.vote_count+' / '+r.member_count+' アカウント';const expired=!r.active||Date.parse(r.expires_at)<=Date.now();const state=document.createElement('p');state.textContent=expired?'参加期限終了':'参加期限：'+new Date(r.expires_at).toLocaleString('ja-JP');card.append(h,p,state,makeButton(expired?'参加期限を延長して開く':'授業を開く',async()=>{if(expired){if(!confirm('参加期限を8時間延長しますか？ 回答の締切状態は維持します。'))return;await rpc('reopen_my_classroom',{p_room:r.room_id})}await openRoom(r)}),makeButton('編集',async()=>{const title=prompt('授業名',r.title);if(title===null)return;const cls=prompt('クラス名',r.class_name);if(cls===null)return;const sub=prompt('教科名',r.subject_name);if(sub===null)return;await rpc('update_classroom_metadata',{p_room:r.room_id,p_title:title,p_class:cls,p_subject:sub});await loadRooms()}),makeButton('削除',async()=>{if(!confirm('「'+r.title+'」と関連する回答を完全に削除しますか？ 元に戻せません。'))return;await rpc('delete_my_classroom',{p_room:r.room_id});await loadRooms()}));out.append(card)}}
async function openRoom(r){const ps=await rpc('list_room_polls',{p_room:r.room_id});epoch++;room=r.room_id;poll=ps[0]?.id||'';$('pollPanel').hidden=true;resultKey='';$('choices').replaceChildren();$('results').replaceChildren();invite=new URL('classroom.html',location.href);invite.searchParams.set('join',r.join_code);$('invite').textContent=invite.href;$('copyInvite').hidden=false;$('showQR').hidden=false;$('endRoom').hidden=false;$('lessonHeading').textContent=r.title;$('create').hidden=true;$('roomListPanel').hidden=true;$('backRooms').hidden=false;start()}
$('classFilter').onchange=drawRooms;$('subjectFilter').onchange=drawRooms;$('roomSearch').oninput=drawRooms;
$('backRooms').onclick=action(async()=>{epoch++;clearInterval(timer);clearTimeout(revealTimer);room='';poll='';resetBoard();resultKey='';$('choices').replaceChildren();$('results').replaceChildren();$('pollPanel').hidden=true;$('create').hidden=false;$('backRooms').hidden=true;$('copyInvite').hidden=true;$('showQR').hidden=true;$('endRoom').hidden=true;$('invite').textContent='';$('lessonHeading').textContent='新しい授業を作る';await loadRooms()});

$('showQR').onclick=action(async()=>{if(!teacher||!room||!invite)return;if(typeof QRCode!=='function')throw Error('QRコードを生成できません。参加リンクを使用してください。');$('qrTitle').textContent=$('lessonHeading').textContent;$('qrImage').replaceChildren();new QRCode($('qrImage'),{text:invite.href,width:420,height:420,colorDark:'#000000',colorLight:'#ffffff',correctLevel:QRCode.CorrectLevel.M});$('qrDialog').showModal()});
$('hideQR').onclick=()=>$('qrDialog').close();
$('endRoom').onclick=action(async()=>{if(!teacher||!room||!confirm('授業を終了し、新規参加と回答を停止しますか？ データは残ります。'))return;await rpc('end_my_classroom',{p_room:room});epoch++;clearInterval(timer);clearTimeout(revealTimer);room='';poll='';resetBoard();resultKey='';$('choices').replaceChildren();$('results').replaceChildren();$('pollPanel').hidden=true;$('create').hidden=false;$('backRooms').hidden=true;$('copyInvite').hidden=true;$('showQR').hidden=true;$('endRoom').hidden=true;$('invite').textContent='';$('lessonHeading').textContent='新しい授業を作る';await loadRooms();status('授業を終了しました。回答データは保存されています。')});

let reflectionLoaded=false,reflectionKey='',reflectionSourceKey='';
function resetReflection(){
 reflectionLoaded=false;reflectionKey='';reflectionSourceKey='';$('reflectionPanel').hidden=true;$('reflectionForm').reset();$('reflectionSources').replaceChildren();$('reflectionInitial').replaceChildren();$('reflectionRecords').replaceChildren();$('reflectionStatus').textContent='';
}
function reflectionCard(parent,title,fields){
 const card=document.createElement('section');card.className='result-card';const h=document.createElement('h3');h.textContent=title;card.append(h);
 for(const [label,value] of fields){const p=document.createElement('p');p.textContent=label+'：'+(value||'記録なし');card.append(p)}parent.append(card);
}
function drawReflection(d,initial,items){
 $('reflectionPanel').hidden=!d?.discussionAt;
 $('openReflection').hidden=!teacher||!d?.discussionAt||!!d.reflectionAt;
 $('closeReflection').hidden=!teacher||!d?.reflectionAt||!!d.closedAt;
 $('reflectionForm').hidden=teacher||!d?.reflectionAt||!!d.closedAt;
 if(!d?.discussionAt)return;
 const mine=!teacher?d.records[0]:null,first=!teacher?initial?.records?.[0]:null;
 if(!teacher&&!reflectionLoaded&&d.reflectionAt){
 reflectionLoaded=true;const select=$('reflectionDecision');select.replaceChildren(...(first?['維持','修正','保留']:['初期記録なし']).map(x=>new Option(x,x)));
 if(mine){select.value=mine.decision;$('reflectionThought').value=mine.thought;$('reflectionReason').value=mine.reason;$('reflectionInfluence').value=mine.influence;$('reflectionUncertainty').value=mine.uncertainty;}
 }
 const sk=JSON.stringify(items);
 if(!teacher&&d.reflectionAt&&sk!==reflectionSourceKey){
 const out=$('reflectionSources'),previous=new Set([...out.querySelectorAll('input:checked')].map(c=>c.value));
 if(!reflectionSourceKey&&mine)for(const r of mine.refs)previous.add(JSON.stringify([r.sourceId,r.sourceVersion,r.segmentId]));
 out.replaceChildren();for(const r of items){const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.value=JSON.stringify([r.sourceId,r.sourceVersion,r.segmentId]);c.checked=previous.has(c.value);label.append(c,document.createTextNode(r.title+' ／ '+r.position+'：'+r.text));out.append(label)}
 if(!items.length)out.textContent='提示された資料はまだありません。';reflectionSourceKey=sk;
 }
 const key=JSON.stringify([d,first]);if(key===reflectionKey)return;reflectionKey=key;
 const before=$('reflectionInitial'),out=$('reflectionRecords');before.replaceChildren();out.replaceChildren();
 if(!teacher)reflectionCard(before,'授業のはじめの考え',first?[['考え',first.hypothesis],['理由',first.reason],['疑問',first.uncertainty]]:[['初期記録','未保存']]);
 const p=document.createElement('p');p.textContent=(d.closedAt?'振り返りを締め切りました。':d.reflectionAt?'振り返りの時間です。':'先生が振り返りを始めるまで待とう。')+(teacher?' 保存済み '+d.records.length+'件':'');out.append(p);
 for(const r of d.records){const pair=document.createElement('section');if(teacher)reflectionCard(pair,'授業のはじめの考え',r.initial?[['考え',r.initial.hypothesis],['理由',r.initial.reason]]:[['初期記録','未保存']]);reflectionCard(pair,'授業のおわりの考え',[['判断',r.decision],['考え',r.thought],['理由',r.reason],['参考になった考え',r.influence],['次の問い',r.uncertainty],['資料',r.refs.map(x=>x.sourceId+' 第'+x.sourceVersion+'版 '+x.segmentId).join('、')],['保存時刻',new Date(r.savedAt).toLocaleString('ja-JP')]]);out.append(pair)}
}
$('openReflection').onclick=action(async()=>{await rpc('set_reflection_phase',{p_room:room,p_close:false});});
$('closeReflection').onclick=action(async()=>{if(!confirm('振り返りを締め切りますか？ 未保存の入力は記録されません。'))return;await rpc('set_reflection_phase',{p_room:room,p_close:true});});
$('reflectionForm').onsubmit=action(async()=>{const refs=[...$('reflectionSources').querySelectorAll('input:checked')].map(c=>{const [sourceId,sourceVersion,segmentId]=JSON.parse(c.value);return {sourceId,sourceVersion,segmentId}});if(refs.length>20)throw Error('資料は20箇所までです。');await rpc('save_reflection',{p_room:room,p_decision:$('reflectionDecision').value,p_thought:$('reflectionThought').value,p_reason:$('reflectionReason').value,p_influence:$('reflectionInfluence').value,p_uncertainty:$('reflectionUncertainty').value,p_refs:refs});$('reflectionStatus').textContent='振り返りを保存しました。';});
let candidateKey='';
function drawCandidates(items){
 $('sourcePresentation').hidden=!teacher;
 if(!teacher)return;
 const related=lessonMeta?.mode==='history'?lessonMeta.relatedSourceIds:null;
 const key=JSON.stringify([items,related]);if(key===candidateKey)return;candidateKey=key;
 if(Array.isArray(related))items=[...items].sort((a,b)=>Number(related.includes(b.sourceId))-Number(related.includes(a.sourceId)));
 const out=$('sourceCandidates');out.replaceChildren();
 if(!items.length)out.textContent='審査済み資料はまだ登録されていません。';
 if(Array.isArray(related)){const note=document.createElement('p');const count=items.filter(r=>related.includes(r.sourceId)).length;note.textContent='この課題に関連する審査済み資料箇所：'+count+'件。その他の審査済み資料も選択できます。';out.append(note);}

 for(const r of items){
 const d=document.createElement('details'),h=document.createElement('summary'),p=document.createElement('p');
 h.textContent=(Array.isArray(related)&&related.includes(r.sourceId)?'関連資料 ／ ':'')+(r.presentedAt?'提示済み：':'未提示：')+r.title+' ／ '+r.position+' ／ 第'+r.sourceVersion+'版';p.textContent=r.kind+'：'+r.text;d.append(h,p);
 if(r.presentedAt){const meta=document.createElement('p');meta.textContent='提示時刻：'+new Date(r.presentedAt).toLocaleString('ja-JP')+' ／ 理由：'+(r.reason||'記録なし');d.append(meta)}
 else{const label=document.createElement('label'),reason=document.createElement('textarea');reason.maxLength=500;label.append(document.createTextNode('提示する理由（教師用・任意）'),reason);d.append(label,makeButton('この箇所を提示する',async()=>{if(!confirm('この資料を参加児童に提示しますか？ 提示履歴は残ります。'))return;await rpc('present_source_segment',{p_room:room,p_source:r.sourceId,p_version:r.sourceVersion,p_segment:r.segmentId,p_reason:reason.value});$('presentationStatus').textContent='資料を提示しました。';candidateKey=''}))}
 out.append(d);
 }
}
$('reloadCandidates').onclick=action(async()=>{candidateKey='';});
let discussionOpen=false;
let thinkingLoaded=false,thinkingKey='',thinkingSourceKey='';
function resetThinking(){discussionOpen=false;
 thinkingLoaded=false;thinkingKey='';thinkingSourceKey='';$('thinkingPanel').hidden=true;$('thinkingForm').reset();$('thinkingStart').reset();$('thinkingSources').replaceChildren();$('thinkingRecords').replaceChildren();$('thinkingStatus').textContent='';
}
function drawThinking(d,items){discussionOpen=!!d?.discussionAt;
 $('thinkingPanel').hidden=false;$('thinkingStart').hidden=!teacher||!!d;
 $('thinkingPrompt').textContent=d?.prompt||'先生が探究課題を設定するまで待とう。';
 $('thinkingForm').hidden=teacher||!d||!!d.discussionAt;
 $('beginDiscussion').hidden=!teacher||!d||!!d.discussionAt;
 const mine=!teacher&&d?.records?.[0];
 if(!thinkingLoaded&&d){thinkingLoaded=true;if(mine){$('hypothesis').value=mine.hypothesis;$('thinkingReason').value=mine.reason;$('uncertainty').value=mine.uncertainty;}}
 const sk=JSON.stringify(items);
 if(sk!==thinkingSourceKey){
 const out=$('thinkingSources'),previous=new Set([...out.querySelectorAll('input:checked')].map(c=>c.value));
 if(!thinkingSourceKey&&mine)for(const r of mine.refs)previous.add(JSON.stringify([r.sourceId,r.sourceVersion,r.segmentId]));
 out.replaceChildren();for(const r of items){const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.value=JSON.stringify([r.sourceId,r.sourceVersion,r.segmentId]);c.checked=previous.has(c.value);label.append(c,document.createTextNode(r.title+' ／ '+r.position+'：'+r.text));out.append(label)}
 if(!items.length)out.textContent='提示された資料はまだありません。';thinkingSourceKey=sk;
 }
 const key=JSON.stringify(d);if(key===thinkingKey)return;thinkingKey=key;
 const out=$('thinkingRecords');out.replaceChildren();if(!d)return;
 const h=document.createElement('p');h.textContent=(d.discussionAt?'討論前の記録は確定しました。':'個人思考の時間です。')+(teacher?' 保存済み '+d.records.length+'件':'');out.append(h);
 for(const r of d.records){const card=document.createElement('section');card.className='result-card';for(const [label,value] of [['考え',r.hypothesis],['理由',r.reason],['まだ分からないこと',r.uncertainty],['保存時刻',new Date(r.savedAt).toLocaleString('ja-JP')]]){const p=document.createElement('p');p.textContent=label+'：'+value;card.append(p)}for(const ref of r.refs){const p=document.createElement('p');p.textContent='資料：'+ref.sourceId+' 第'+ref.sourceVersion+'版 '+ref.segmentId;card.append(p)}out.append(card)}
}
let historyTopics=[];
$('historyLoad')?.addEventListener('click',async()=>{if(!teacher||!room)return;const current=room,button=$('historyLoad'),select=$('historyTopic');button.disabled=true;try{const res=await fetch('data/tokaido-curriculum-integrated-draft.json');if(!res.ok)throw Error('課題台帳を取得できません');const d=await res.json();if(!Array.isArray(d.records)||d.records.length!==66||!d.records.every((r,i)=>r.verse===i+1&&typeof r.questionCandidate==='string'))throw Error('課題台帳の形式が不正です');if(!teacher||room!==current)return;historyTopics=d.records.map(r=>({id:r.id,label:'第'+r.verse+'番 '+r.terms.join('・')+'：'+r.questionCandidate,prompt:r.questionCandidate}));historyTopics.splice(1,0,{id:'T001-shinbashi',label:'第1番 発展：新橋停車場の立地',prompt:'なぜ新橋が最初の鉄道の出発駅に選ばれたのだろう。'},{id:'T002-takanawa',label:'第2番 発展：高輪築堤',prompt:'なぜ高輪では海の上に鉄道を造ったのだろう。'});select.replaceChildren(new Option('課題を選ぶ',''),...historyTopics.map(t=>new Option(t.label,t.id)));select.disabled=false;$('historyApply').disabled=true;$('historyDetail').textContent='全66番と発展課題2件を読み込みました。研究中の候補です。';}catch(e){$('historyDetail').textContent=e.message;}finally{button.disabled=false;}});
$('historyTopic')?.addEventListener('change',()=>{const t=historyTopics.find(t=>t.id===$('historyTopic').value);$('historyApply').disabled=!t;$('historyDetail').textContent=t?t.prompt+'（史料審査前）':'';});
$('historyApply')?.addEventListener('click',()=>{if(!teacher||!room)return;const t=historyTopics.find(t=>t.id===$('historyTopic').value);if(!t)return;const field=$('inquiryPrompt');if(field.value.trim()&&field.value!==t.prompt&&!confirm('入力済みの探究課題を置き換えますか？'))return;field.value=t.prompt;field.focus();});
$('t001Preset')?.addEventListener('click',()=>{if(!teacher||!room)return;const field=$('inquiryPrompt'),value='なぜ新橋が最初の鉄道の出発駅に選ばれたのだろう。地図や資料を根拠に、土地・水運・外国人居留地・市街地との関係を考えよう。分からないことは保留してよい。';if(field.value.trim()&&field.value!==value&&!confirm('入力済みの探究課題を置き換えますか？'))return;field.value=value;$('t001Notice').hidden=false;field.focus();});
$('thinkingStart').onsubmit=action(async()=>{await rpc('start_initial_thinking',{p_room:room,p_prompt:$('inquiryPrompt').value});$('thinkingStatus').textContent='個人思考を開始しました。'});
$('thinkingForm').onsubmit=action(async()=>{const refs=[...$('thinkingSources').querySelectorAll('input:checked')].map(c=>{const [sourceId,sourceVersion,segmentId]=JSON.parse(c.value);return {sourceId,sourceVersion,segmentId}});if(refs.length>20)throw Error('資料は20箇所まで選べます。');await rpc('save_initial_thought',{p_room:room,p_hypothesis:$('hypothesis').value,p_reason:$('thinkingReason').value,p_uncertainty:$('uncertainty').value,p_refs:refs});$('thinkingStatus').textContent='考えを保存しました。締切前なら修正できます。'});
$('beginDiscussion').onclick=action(async()=>{if(!confirm('個人思考を締め切りますか？ 保存済みの記録は以後修正できません。'))return;await rpc('begin_inquiry_discussion',{p_room:room});$('thinkingStatus').textContent='個人思考を締め切りました。'});
let seenPublished=null;
let presented=[],chosenRefs=new Map(),sourceKey='';
const refKey=r=>JSON.stringify([r.sourceId,r.sourceVersion,r.segmentId,r.role]);
function drawSources(items){
 const key=JSON.stringify(items);if(key===sourceKey)return;sourceKey=key;presented=items;
 const valid=new Set(items.flatMap(s=>['きっかけ','根拠'].map(role=>refKey({...s,role}))));
 for(const k of chosenRefs.keys())if(!valid.has(k))chosenRefs.delete(k);
 const out=$('presentedSources');out.replaceChildren();
 if(!items.length)out.textContent='先生から提示された資料はまだありません。';
 for(const s of items){
 const d=document.createElement('details'),h=document.createElement('summary'),p=document.createElement('p');
 h.textContent=s.title+' ／ '+s.position+' ／ 第'+s.sourceVersion+'版';p.textContent=s.kind+'：'+s.text;d.append(h,p);
 for(const role of ['きっかけ','根拠']){
 const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';
 const r={sourceId:s.sourceId,sourceVersion:s.sourceVersion,segmentId:s.segmentId,role},k=refKey(r);c.checked=chosenRefs.has(k);
 c.onchange=()=>{if(c.checked&&chosenRefs.size>=20){c.checked=false;qstatus('資料参照は20件までです。');return}if(c.checked)chosenRefs.set(k,r);else chosenRefs.delete(k);$('refCount').textContent=chosenRefs.size+'件を選択中'};
 label.append(c,document.createTextNode(role));d.append(label);
 }out.append(d);
 }$('refCount').textContent=chosenRefs.size+'件を選択中';
}
function clearRefs(){chosenRefs.clear();sourceKey='';drawSources(presented);}

const learningAnalysis=createAnalysis({root:$('analysisPanel'),rpc,action,getRoom:()=>room,isTeacher:()=>teacher});
const thinkingCanvas=createCanvas({root:$('canvasPanel'),rpc,action,getRoom:()=>room,isTeacher:()=>teacher});
let boardKey='',boardRoom='',boardLoading=false,boardGeneration=0;
const qstatus=t=>$('questionStatus').textContent=t;
function resetBoard(){document.body.classList.remove('tokaido-history');$('historyMaterialPanel')?.remove();$('lessonModeInfo').textContent='';lessonMetaEpoch=-1;seededEpoch=-1;learningAnalysis.reset();thinkingCanvas.reset();resetReflection();candidateKey='';$('sourcePresentation').hidden=true;$('sourceCandidates').replaceChildren();$('presentationStatus').textContent='';if($('commentDialog').open)$('commentDialog').close();resetThinking();presented=[];chosenRefs.clear();sourceKey='';drawSources([]);seenPublished=null;boardGeneration++;boardKey='';boardRoom='';$('questionPanel').hidden=true;$('pendingNotes').replaceChildren();$('sharedNotes').replaceChildren();$('questionForm').reset();$('categoryForm').reset();qstatus('')}
async function refreshBoard(){
 if(!room||busy||boardLoading)return;
 if(boardRoom!==room){resetBoard();boardRoom=room}
 const current=room,g=boardGeneration,e=epoch;boardLoading=true;
 try{const [data,items,refs,thinking,comments,candidates,reflection,canvas]=await Promise.all([rpc('read_question_board',{p_room:current}),rpc('read_presented_sources',{p_room:current}),rpc('read_question_source_refs',{p_room:current}),rpc('read_initial_thinking',{p_room:current}),rpc('read_discussion_comments',{p_room:current}),teacher?rpc('list_source_candidates',{p_room:current}):Promise.resolve([]),rpc('read_reflections',{p_room:current}),rpc('read_canvas',{p_room:current})]);if(room!==current||g!==boardGeneration||busy)return;
 const meta=await restoreLesson(e,current);if(!meta||epoch!==e||room!==current||g!==boardGeneration||busy)return;
 if(teacher&&!thinking&&meta.topicDetail&&seededEpoch!==epoch){if(!$('inquiryPrompt').value.trim())$('inquiryPrompt').value=meta.topicDetail.prompt;seededEpoch=epoch;}
 learningAnalysis.show();thinkingCanvas.draw(data,canvas,teacher||!thinking||!!thinking.discussionAt);drawCandidates(candidates);drawThinking(thinking,items);drawReflection(reflection,thinking,items);$('questionPanel').hidden=!teacher&&(meta.mode==='travel'?!!thinking&&!thinking.discussionAt:!thinking||!thinking.discussionAt);$('questionForm').hidden=teacher;$('categoryForm').hidden=!teacher;
 drawSources(items);for(const n of data.notes){n.refs=refs.filter(r=>r.noteId===n.id);n.comments=comments.filter(c=>c.noteId===n.id)}const key=JSON.stringify([data,discussionOpen]);if(key!==boardKey){drawBoard(data);boardKey=key}
 }catch(e){if(room===current&&g===boardGeneration){learningAnalysis.reset();thinkingCanvas.reset();$('reflectionPanel').hidden=true;$('sourcePresentation').hidden=true;$('thinkingPanel').hidden=true;$('questionPanel').hidden=false;$('questionForm').hidden=true;$('categoryForm').hidden=true;$('pendingNotes').replaceChildren();$('sharedNotes').replaceChildren();boardKey='';qstatus('疑問ボードを取得できません：'+e.message)}}finally{boardLoading=false}
}
function discussionElement(n){
 const section=document.createElement('section');section.className='discussion-comments';
 for(const c of n.comments||[]){
 const box=document.createElement('div'),meta=document.createElement('small'),body=document.createElement('p');
 meta.textContent=c.kind+(c.mine?'・あなたのコメント':'')+(!c.published?'・公開待ち':'');body.textContent=c.body;box.append(meta,body);
 for(const r of c.refs){const d=document.createElement('details'),h=document.createElement('summary'),p=document.createElement('p');h.textContent=r.title+' ／ '+r.position;p.textContent='第'+r.sourceVersion+'版・'+r.kind+'：'+r.text;d.append(h,p);box.append(d)}
 if(teacher)box.append(makeButton(c.published?'非公開にする':'公開する',async()=>{await rpc('moderate_discussion_comment',{p_room:room,p_comment:c.id,p_published:!c.published});boardKey=''}));
 if(teacher||c.mine)box.append(makeButton('コメントを削除',async()=>{if(!confirm('コメントを削除しますか？'))return;await rpc('delete_discussion_comment',{p_room:room,p_comment:c.id});boardKey=''}));
 section.append(box);
 }
 if(!teacher&&n.published&&discussionOpen)section.append(makeButton('コメントを書く',async()=>{
 const dialog=$('commentDialog');$('commentForm').reset();$('commentNote').value=n.id;$('commentTarget').textContent=n.body;
 const out=$('commentSources');out.replaceChildren();for(const r of presented){const label=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.value=JSON.stringify({sourceId:r.sourceId,sourceVersion:r.sourceVersion,segmentId:r.segmentId});label.append(c,document.createTextNode(r.title+' ／ '+r.position+'：'+r.text));out.append(label)}
 dialog.showModal();
 }));
 return section;
}
$('commentCancel').onclick=()=>$('commentDialog').close();
$('commentForm').onsubmit=action(async()=>{
 const refs=[...$('commentSources').querySelectorAll('input:checked')].map(c=>JSON.parse(c.value));
 if(refs.length>20)throw Error('資料は20箇所までです。');
 await rpc('submit_discussion_comment',{p_room:room,p_note:$('commentNote').value,p_kind:$('commentKind').value,p_body:$('commentBody').value,p_refs:refs});
 $('commentDialog').close();$('commentForm').reset();boardKey='';qstatus('コメントを送りました。先生の公開を待ってね。');
});
function noteElement(n,categories){
 const card=document.createElement('section');card.className='sticky-note';
 const meta=document.createElement('small');meta.textContent=n.kind+(n.mine?'・あなたの付箋':'')+(!n.published?'・公開待ち':'');
 const body=document.createElement('p');body.textContent=n.body;card.append(meta,body);
 if(n.source){const source=document.createElement('small');source.textContent='資料：'+n.source;card.append(source)}
 for(const r of n.refs||[]){const d=document.createElement('details'),h=document.createElement('summary'),p=document.createElement('p');h.textContent=r.role+'：'+r.title+' ／ '+r.position;p.textContent='第'+r.sourceVersion+'版・'+r.kind+'：'+r.text;d.append(h,p);card.append(d)}
 if(teacher){const select=document.createElement('select');select.setAttribute('aria-label','付箋の分類');for(const c of categories)select.add(new Option(c,c));select.value=n.category;
 select.onchange=action(async()=>{await rpc('moderate_question',{p_room:room,p_note:n.id,p_category:select.value,p_published:n.published});boardKey=''});
 card.append(select,makeButton(n.published?'非公開にする':'公開する',async()=>{await rpc('moderate_question',{p_room:room,p_note:n.id,p_category:select.value,p_published:!n.published});boardKey=''}))}
 card.append(discussionElement(n));
 if(teacher||n.mine)card.append(makeButton('付箋を消す',async()=>{if(!confirm('この付箋を消しますか？ みんなのボードからも消えます。'))return;await rpc('delete_question',{p_room:room,p_note:n.id});boardKey='';qstatus('付箋を削除しました。')}));
 return card
}
function drawBoard(data){
 const records=[{name:'未分類',color:'#f1dce5'},...data.categories.map(c=>typeof c==='string'?{name:c,color:'#fae7a6'}:c)],categories=records.map(c=>c.name),pending=$('pendingNotes'),shared=$('sharedNotes');pending.replaceChildren();shared.replaceChildren();
 const waiting=data.notes.filter(n=>!n.published);if(waiting.length){const h=document.createElement('h3');h.textContent=teacher?'公開待ちの付箋':'あなたの公開待ちの付箋';pending.append(h);const grid=document.createElement('div');grid.className='sticky-grid';for(const n of waiting)grid.append(noteElement(n,categories));pending.append(grid)}
 const previous=seenPublished;seenPublished=new Set(data.notes.filter(n=>n.published).map(n=>n.id));
 categories.forEach((c,i)=>{const section=document.createElement('section');section.className='sticky-category';section.style.setProperty('--note-color',records[i].color);const notes=data.notes.filter(n=>n.published&&n.category===c);const h=document.createElement('h3');h.textContent=c+'（'+notes.length+'枚）';const grid=document.createElement('div');grid.className='sticky-grid';for(const n of notes){const card=noteElement(n,categories);if(previous&&!previous.has(n.id)){card.classList.add('sticky-new');const mark=document.createElement('small');mark.textContent='新着';mark.className='sticky-new-label';card.prepend(mark);setTimeout(()=>mark.remove(),5000)}grid.append(card)}section.append(h);if(teacher&&i>0){const tools=document.createElement('div');tools.className='category-tools';tools.append(makeButton('名前・色を変更',async()=>{const name=prompt('分類名',c);if(name===null)return;const color=prompt('色（#から始まる6桁のカラーコード）',records[i].color);if(color===null)return;if(!/^#[0-9a-f]{6}$/i.test(color))throw Error('色の形式を確認してください。');await rpc('edit_question_category',{p_room:room,p_old:c,p_name:name,p_color:color});boardKey=''}),makeButton('分類を削除',async()=>{if(!confirm('分類を削除しますか？ 付箋は未分類に戻ります。'))return;await rpc('remove_question_category',{p_room:room,p_name:c});boardKey=''}));const picker=document.createElement('input');picker.type='color';picker.value=records[i].color;picker.setAttribute('aria-label',c+'の色');picker.onchange=action(async()=>{await rpc('edit_question_category',{p_room:room,p_old:c,p_name:c,p_color:picker.value});boardKey=''});tools.prepend(picker);section.append(tools)}section.append(grid);shared.append(section)})
}
$('questionForm').onsubmit=action(async()=>{await rpc('submit_question_with_refs',{p_room:room,p_body:$('questionBody').value,p_kind:$('questionKind').value,p_source:$('questionSource').value,p_refs:[...chosenRefs.values()]});$('questionForm').reset();clearRefs();boardKey='';qstatus('付箋を送りました。先生の公開を待ってね。')});
$('categoryForm').onsubmit=action(async()=>{await rpc('add_question_category',{p_room:room,p_name:$('categoryName').value});$('categoryForm').reset();boardKey='';qstatus('分類を追加しました。')});

async function restoreParticipant(){
 let saved;try{saved=JSON.parse(sessionStorage.getItem(SESSION_KEY)||'null')}catch{return}
 if(!saved||typeof saved.refreshToken!=='string'||typeof saved.token!=='string'||!Number.isFinite(saved.expiresAt))return;
 $('forgetParticipant').hidden=false;token=saved.token;refreshToken=saved.refreshToken;expiresAt=saved.expiresAt;participantCode=typeof saved.code==='string'?saved.code:'';
 if(!code&&participantCode)$('code').value=participantCode;
 if($('code').value)await $('join').onsubmit();
}
window.addEventListener('online',()=>{if(room){refresh();refreshBoard()}});
$('forgetParticipant').onclick=action(async()=>{if(!confirm('以前の参加記録に戻れなくなる可能性があります。別の参加者として開始しますか？'))return;clearSession();token='';refreshToken='';expiresAt=0;participantCode='';$('forgetParticipant').hidden=true;status('新しい参加者として参加できます。')});
restoreParticipant();
