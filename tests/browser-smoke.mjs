import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
for(const engine of [chromium,webkit]){
 const browser=await engine.launch();
 try{
 const context=await browser.newContext({viewport:{width:1024,height:768}});
 const page=await context.newPage();const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>new URL(route.request().url()).origin==='http://127.0.0.1:8765'?route.continue():route.abort());
 await page.goto('http://127.0.0.1:8765/classroom.html');
 await page.locator('#join').waitFor({state:'visible'});
 await page.locator('#login').waitFor({state:'visible'});
 assert.equal(await page.locator('#questionPanel').isVisible(),false);
 assert.equal(await page.locator('#reflectionPanel').isVisible(),false);
 await page.goto('http://127.0.0.1:8765/index.html');
 await page.evaluate(()=>navigator.serviceWorker.ready);
 await page.reload();
 await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
 // Simulate an unreachable origin without WebKit's offline emulation.
 // The server is stopped by the test harness; verify actual fetch rejection.
 const response=await page.request.post('http://127.0.0.1:8766/offline');
 assert.equal(response.status(),200);
 await assert.rejects(()=>page.request.get('http://127.0.0.1:8765/index.html',{timeout:3000}));
 await page.reload();
 assert.ok(await page.locator('body').isVisible());
 await page.goto('http://127.0.0.1:8765/classroom.html');
 await page.locator('#join').waitFor({state:'visible'});
 assert.deepEqual(errors,[]);
 const resumed=await page.request.post('http://127.0.0.1:8766/online');assert.equal(resumed.status(),200);
 await page.reload();await page.locator('#join').waitFor({state:'visible'});
 assert.deepEqual(errors,[]);
 console.log(engine.name()+': online, unreachable origin and recovery passed');
 }finally{await browser.close()}
}
