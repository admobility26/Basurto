import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {webcrypto} from 'node:crypto';
const source=fs.readFileSync(new URL('../static/course-launch.mjs',import.meta.url),'utf8');
async function launch(search,remembered,schoolId='client-school'){
 const calls=[],nodes={'h1':{},'#message':{}};let destination;
 const context={URL,URLSearchParams,crypto:webcrypto,JSON,Error,sessionStorage:{getItem:()=>JSON.stringify({id:remembered})},location:{search,hostname:'example.test',replace:v=>{destination=v}},document:{querySelector:s=>nodes[s]},fetch:async(url,options)=>{calls.push({url,options});return {ok:true,json:async()=>url.startsWith('/api/bootstrap')?{csrf:'qa-csrf',schoolId}:{url:'https://basurto-cursos.admobility26.workers.dev/c/'+'a'.repeat(64)+'/index.html'}}}};
 await vm.runInNewContext('(async()=>{'+source+'})()',context);return {calls,nodes,destination};
}
test('new-tab course opening explicitly retains the chosen school over a remembered school',async()=>{
 const r=await launch('?id=course-1&school=client-school','basurto');assert.equal(r.calls.length,2);assert.equal(r.calls[0].url,'/api/bootstrap?school=client-school');assert.equal(r.calls[1].url,'/api/training/action?school=client-school');assert.equal(JSON.parse(r.calls[1].options.body).id,'course-1');assert(r.destination.includes('/c/'));
});
test('a course tab works without session storage and refuses mismatched or invalid schools',async()=>{
 assert((await launch('?id=course-1&school=client-school',null)).destination);
 const mismatch=await launch('?id=course-1&school=client-school',null,'another-school');assert.equal(mismatch.calls.length,1);assert.equal(mismatch.destination,undefined);assert.match(mismatch.nodes['#message'].textContent,/autoescuela/);
 const invalid=await launch('?id=course-1&school=../bad',null);assert.equal(invalid.calls.length,0);assert.equal(invalid.destination,undefined);
});
