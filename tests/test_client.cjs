// Unit tests for the actual client functions with an in-memory storage adapter.
// No browser automation: the UI is verified separately in Chrome.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{webcrypto}=require('node:crypto');
const storage=new Map(),records=new Map();
const db={transaction(){const tx={objectStore(){return {put(value,key){records.set(key,structuredClone(value));setTimeout(()=>tx.oncomplete?.(),0)},delete(key){records.delete(key);setTimeout(()=>tx.oncomplete?.(),0)},get(key){const r={};setTimeout(()=>{r.result=records.get(key);r.onsuccess?.()},0);return r}}}};return tx},close(){}};
const context={crypto:webcrypto,TextEncoder,TextDecoder,Uint8Array,Date,JSON,Number,String,Set,Map,Promise,Array,Object,console,AbortSignal,setTimeout,clearTimeout,setInterval(){},navigator:{onLine:true},window:{addEventListener(){}},document:{querySelector(){return {classList:{add(){},remove(){}},querySelectorAll(){return [{},{},{}]}}}},sessionStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},indexedDB:{open(){const r={};setTimeout(()=>{r.result=db;r.onsuccess?.()},0);return r}},btoa:v=>Buffer.from(v,'binary').toString('base64'),atob:v=>Buffer.from(v,'base64').toString('binary'),fetch:async()=>{throw new Error('offline')}};
vm.createContext(context);let src=fs.readFileSync('static/app.js','utf8');src=src.slice(0,src.lastIndexOf('(async()=>'));vm.runInContext(src,context);
(async()=>{
 await vm.runInContext(`state={user:{id:'teacher-a',expires:Date.now()/1000+3600},students:[],lessons:[],server_time:new Date().toISOString()};csrf='test';drafts={lesson:{note:'Nota ficticia'}};persist()`,context);
 const key=storage.get('basurto-key'),id=storage.get('basurto-cache-id');assert.notEqual(key,id);assert(records.has(id));assert(!records.has(key));assert(!JSON.stringify([...records]).includes('Nota ficticia'));
 assert.equal(await vm.runInContext(`state=null;drafts={};restore()`,context),true);assert.equal(vm.runInContext('drafts.lesson.note',context),'Nota ficticia');
 await vm.runInContext(`offline=true;saveAction({action:'book',student_id:'s1',start:'2027-01-01T09:00:00Z'})`,context);assert.equal(vm.runInContext('pending.length',context),1);assert.equal(vm.runInContext('state.lessons.length',context),0);
 await vm.runInContext(`state=null;pending=[];restore()`,context);assert.equal(vm.runInContext('pending.length',context),1);
 await vm.runInContext('state.user.expires=0;persist();state=null;pending=[]',context);assert.equal(await vm.runInContext('restore()',context),true);assert.equal(vm.runInContext('pending.length',context),1);
 storage.set('basurto-key',Buffer.alloc(32,9).toString('base64'));assert.equal(await vm.runInContext('restore()',context),false);storage.set('basurto-key',key);
 await vm.runInContext(`state.user.expires=Date.now()/1000+3600;offline=true;pending=[];saveAction({action:'incident',lesson_id:'lesson',operation_id:'incident-retry',description:'Fictitious incident'})`,context);assert.equal(vm.runInContext('pending[0].data.operation_id',context),'incident-retry');assert.equal(await vm.runInContext('state=null;pending=[];restore()',context),true);assert.equal(vm.runInContext('pending[0].data.description',context),'Fictitious incident');
 await vm.runInContext('wipe()',context);assert.equal(records.size,0);assert.equal(storage.has('basurto-key'),false);
 let nativeRecord=null;context.window.NativeVault={write:async r=>{nativeRecord=structuredClone(r)},read:async()=>structuredClone(nativeRecord),clear:async()=>{nativeRecord=null}};
 await vm.runInContext(`state={user:{id:'teacher-a',expires:0},students:[],lessons:[]};pending=[{data:{action:'sheet',note:'Pending after restart'}}];drafts={lesson:{note:'Draft after restart'}};persist()`,context);assert.equal(storage.size,0);
 assert.equal(await vm.runInContext(`state=null;pending=[];drafts={};restore()`,context),true);assert.equal(vm.runInContext('pending[0].data.note',context),'Pending after restart');
 context.fetch=async()=>({ok:true,json:async()=>({user:{id:'another-account'}})});await assert.rejects(()=>vm.runInContext('refresh()',context),/pendientes/);assert.equal(nativeRecord.state.user.id,'teacher-a');assert.equal(vm.runInContext('pending.length',context),1);
 await vm.runInContext('wipe()',context);assert.equal(nativeRecord,null);
 let renderCount=0;context.recordRender=()=>renderCount++;
 vm.runInContext(`render=()=>recordRender();state={user:{id:'office',expires:Date.now()/1000+3600},incidents_revision:'old'};pending=[];drafts={};offline=false;tab='incidents';`,context);
 context.fetch=async()=>({ok:true,json:async()=>({user:{id:'office',expires:vm.runInContext('state.user.expires',context)},incidents_revision:'new',server_time:new Date().toISOString()})});
 await vm.runInContext('sync()',context);assert.equal(renderCount,1,'An incident-only server change must refresh the view');
 await assert.rejects(()=>vm.runInContext(`saveAction({action:'delete_record'})`,context),/conexión/);
 await assert.rejects(()=>vm.runInContext(`saveAction({action:'edit_user',password:'private'})`,context),/conexión/);
 assert.equal(vm.runInContext('pending.length',context),0);
 // A lost response after reviewing a conflict must retry the exact saved operation.
 vm.runInContext(`state={user:{id:'office',expires:Date.now()/1000+3600},lessons:[]};pending=[{data:{action:'incident',lesson_id:'review',operation_id:'old',description:'Review fixture'},error:'Class changed'}];offline=false;`,context);
 let submittedId;context.fetch=async(url,opts)=>{submittedId=JSON.parse(opts.body).operation_id;throw Error('response lost')};
 await vm.runInContext(`sendReviewedProposal(pending[0],{lesson_context:{vehicle_id:'v'}})`,context);
 assert.notEqual(submittedId,'old');assert.equal(nativeRecord.pending[0].data.operation_id,submittedId);assert.equal(nativeRecord.pending[0].error,undefined);
 await vm.runInContext('state=null;pending=[];restore()',context);assert.equal(vm.runInContext('pending[0].data.operation_id',context),submittedId);
 const retryIds=[];context.fetch=async(url,opts)=>{if(url.endsWith('/action')){retryIds.push(JSON.parse(opts.body).operation_id);return {ok:true,json:async()=>({ok:true})}}return {ok:true,json:async()=>({user:{id:'office',expires:Date.now()/1000+3600},server_time:new Date().toISOString(),lessons:[]})}};
 await vm.runInContext(`tab='today';sync()`,context);assert.deepEqual(retryIds,[submittedId]);assert.equal(vm.runInContext('pending.length',context),0);
 let licenseGates=0;context.recordGate=()=>licenseGates++;
 vm.runInContext(`showLicenseGate=()=>recordGate();state={user:{id:'office',expires:Date.now()/1000+3600}};pending=[{data:{action:'sheet',note:'retain'}}];drafts={lesson:{note:'retain draft'}};offline=false;`,context);
 context.fetch=async()=>({ok:false,status:423,json:async()=>({error:'Centro suspendido'})});
 const beforeSuspension=renderCount;await vm.runInContext('startAccount()',context);await vm.runInContext('persist()',context);
 assert.equal(renderCount,beforeSuspension,'A definitive suspension must not fall back to the cached application');assert(licenseGates>0);assert.equal(nativeRecord.state.licenseBlocked,true);assert.equal(vm.runInContext('pending.length',context),1);assert.equal(vm.runInContext('drafts.lesson.note',context),'retain draft');
 await assert.rejects(()=>vm.runInContext(`saveAction({action:'sheet'})`,context),/acceso/);
 // Recovery destinations override a remembered center only when no local work can be lost.
 context.URLSearchParams=URLSearchParams;context.location={search:'?school=other'};
 let chosen,clears=0;const savedSchool={id:'basurto',name:'Saved school'};
 context.window.SchoolPortal={current:savedSchool,clear(){clears++},async start(saved){chosen=saved?.id||new URLSearchParams(context.location.search).get('school')}};
 const warning=await vm.runInContext('selectInitialSchool(true)',context);
 assert.match(warning,/pendientes/);assert.equal(chosen,'basurto');assert.equal(clears,0);
 assert.equal(vm.runInContext('pending.length',context),1);assert.equal(vm.runInContext('drafts.lesson.note',context),'retain draft');
 await vm.runInContext('pending=[];drafts={};persist()',context);
 assert.equal(await vm.runInContext('selectInitialSchool(true)',context),'');assert.equal(chosen,'other');assert.equal(clears,1);assert.equal(nativeRecord,null);assert.equal(vm.runInContext('state',context),null);
 context.location.search='?school=basurto';await vm.runInContext('selectInitialSchool(true)',context);assert.equal(chosen,'basurto');assert.equal(clears,1);
 context.location.search='';await vm.runInContext('selectInitialSchool(true)',context);assert.equal(chosen,'basurto');assert.equal(clears,1);
 console.log('PASS: native encrypted adapter restart, expired-session pending retention, account isolation; encrypted cache, separate key/id, reload recovery, provisional offline reservation, wrong-key rejection and logout cleanup');
})().catch(e=>{console.error(e);process.exitCode=1});
