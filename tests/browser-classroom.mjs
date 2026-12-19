import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
const origin='http://127.0.0.1:8765',room='00000000-0000-4000-8000-000000000010',code='00000000-0000-4000-8000-000000000011';
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
 const context=await browser.newContext({serviceWorkers:'block'});
 const page=await context.newPage(),errors=[],calls=[];
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',async route=>{
 const u=new URL(route.request().url());
 if(u.origin===origin)return route.continue();
 const name=u.pathname.split('/').pop(),body=route.request().postDataJSON();
 calls.push({name,body});
 const data={
 token:{access_token:'mock',refresh_token:'mock',expires_in:3600},
 list_my_classrooms:[],
 create_classroom_with_mode:{room_id:room,join_code:code,poll_id:null},
 read_lesson_mode:{mode:'history',topic:'T001-shinbashi',minutes:45},
 read_question_board:{notes:[],categories:[]},
 read_presented_sources:[],read_question_source_refs:[],read_initial_thinking:null,
 read_discussion_comments:[],list_source_candidates:[],read_reflections:null,read_canvas:{positions:[],links:[],groups:[]}
 };
 if(!Object.hasOwn(data,name))return route.fulfill({status:400,json:{message:'Unexpected RPC '+name}});
 return route.fulfill({json:data[name]});
 });
 await page.goto(origin+'/classroom.html');
 await page.locator('#email').fill('teacher@example.invalid');
 await page.locator('#password').fill('mock-password');
 await page.locator('#login button').click();
 await page.locator('#create').waitFor({state:'visible'});
 await page.locator('#lessonMode').selectOption('history');
 await page.waitForFunction(()=>!document.querySelector('#createTopic').disabled);
 assert.equal(await page.locator('#createTopic option').count(),69);
 await page.locator('#createTopic').selectOption('T001-shinbashi');
 await page.locator('#create button').click();
 await page.locator('#historyMaterialPanel').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.querySelector('#historyMaterialPanel')?.textContent.includes('児童向け公開不可'));
 assert.equal(await page.locator('#pollPanel').isVisible(),false);
 assert.equal(await page.locator('#historyLoad').isVisible(),false);
 assert.equal(await page.locator('#create').isVisible(),false);
 const created=calls.find(c=>c.name==='create_classroom_with_mode');
 assert.equal(created.body.p_mode,'history');
 assert.equal(created.body.p_topic,'T001-shinbashi');
 assert.equal(created.body.p_minutes,45);
 assert.deepEqual(errors,[]);
 console.log(engine.name()+': teacher history creation passed');
 }finally{await browser.close()}
}
