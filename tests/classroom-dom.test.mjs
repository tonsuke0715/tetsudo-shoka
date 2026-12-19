import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const html=read('classroom.html'),js=read('classroom.js');
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);
test('unique classroom element IDs',()=>assert.equal(new Set(ids).size,ids.length));
test('static classroom element references resolve',()=>{const dynamic=new Set(['historyMaterialPanel']);for(const m of js.matchAll(/\$\('([^']+)'\)/g))assert.ok(ids.includes(m[1])||dynamic.has(m[1]),m[1])});
