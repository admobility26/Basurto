import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
// Exercise the real event handlers. A server-only test misses errors before fetch.
function client(){
 const nodes=new Map();const get=key=>{if(!nodes.has(key))nodes.set(key,{innerHTML:'',textContent:'',disabled:false,open:false,querySelector:()=>get(key+' button'),querySelectorAll:()=>[],showModal(){this.open=true},close(){this.open=false},reset(){this.didReset=true},append(){},classList:{add(){},remove(){}}});return nodes.get(key)};
 const ctx={crypto:webcrypto,Date,JSON,Number,String,Set,Map,Promise,Array,Object,console,URLSearchParams,setTimeout(){},setInterval(){},navigator:{onLine:true},window:{addEventListener(){}},document:{querySelector:get,querySelectorAll:()=>[],createElement:()=>({})},FormData:class{constructor(form){this.values=form.values}[Symbol.iterator](){return Object.entries(this.values)[Symbol.iterator]()}}};
 vm.createContext(ctx);let code=fs.readFileSync(new URL('../static/app.js',import.meta.url),'utf8');code=code.slice(0,code.lastIndexOf('(async()=>'));vm.runInContext(code,ctx);
 const calls=[];ctx.send=async value=>{calls.push(JSON.parse(JSON.stringify(value)));if(ctx.reject)throw Error('Network response missing')};
 vm.runInContext("state={user:{id:'admin',role:'admin',expires:Date.now()/1000+3600},users:[],students:[]};directAction=data=>send(data);refresh=async()=>{};render=()=>{};",ctx);
 return {ctx,get,calls,run:code=>vm.runInContext(code,ctx),submit:async id=>get(id).onsubmit({preventDefault(){},target:get(id)})};
}
test('manual account form sends once, reports failure and retries the same operation without queueing the password',async()=>{
 const c=client();c.run('renderAccounts()');c.get('#newAccount').onclick();
 const form=c.get('#accountForm');form.values={name:'Teacher fixture',username:'Teacher@example.test',password:'Test-password-123',role:'teacher'};
 c.ctx.reject=true;await c.submit('#accountForm');assert.equal(c.calls.length,1);assert.equal(c.calls[0].action,'create_user');assert(!('lesson_context' in c.calls[0]));assert.match(c.get('#accountError').textContent,/Network response missing/);assert.equal(c.get('#accountForm button').disabled,false);assert.equal(c.run('pending.length'),0);
 const first=c.calls[0].operation_id;c.ctx.reject=false;await c.submit('#accountForm');assert.equal(c.calls[1].operation_id,first);assert.equal(form.didReset,true);assert.equal(c.get('#modal').open,false);assert.equal(c.run('pending.length'),0);
});
test('manager manual creation uses the same working form and changing payload creates a fresh operation',async()=>{
 const c=client();c.run("state.user.role='manager';renderAccounts()");c.get('#newAccount').onclick();
 c.get('#accountForm').values={name:'Teacher fixture',username:'teacher@example.test',password:'Test-password-123',role:'teacher'};c.ctx.reject=true;await c.submit('#accountForm');c.get('#accountForm').values.name='Changed name';c.ctx.reject=false;await c.submit('#accountForm');assert.notEqual(c.calls[0].operation_id,c.calls[1].operation_id);assert.equal(c.calls[1].role,'teacher');assert.equal(c.get('#accountForm').didReset,true);
});
test('incident follow-up submits and preserves the retry identifier when a response is lost',async()=>{
 const c=client();c.ctx.incident={id:'i',category:'other',status:'open',student_id:'s',author_id:'admin',vehicle_label:'Fixture',occurred_at:'2026-01-01',created_at:'2026-01-01',location:'Fixture',description:'Fixture',measures:'',updates:[],version:1};
 c.run('request=async()=>incident');await c.run("incidentDetail('i')");c.get('#followupForm').values={note:'Follow-up fixture',status:'reviewing'};c.ctx.reject=true;await c.submit('#followupForm');assert.equal(c.calls[0].action,'incident_update');assert(!('lesson_context' in c.calls[0]));assert.match(c.get('#followupError').textContent,/Network response missing/);assert.equal(c.get('#followupForm button').disabled,false);
 c.ctx.reject=false;await c.submit('#followupForm');assert.equal(c.calls[0].operation_id,c.calls[1].operation_id);
});
