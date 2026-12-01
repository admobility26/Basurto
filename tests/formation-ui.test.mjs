import {test} from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
const source=fs.readFileSync(new URL('../static/training.js',import.meta.url),'utf8');
async function formation(role,native){
 const nodes=new Map();const get=s=>{if(!nodes.has(s))nodes.set(s,{innerHTML:'',value:'',classList:{add(){},remove(){}},querySelectorAll:()=>[]});return nodes.get(s)};
 const ctx={window:{addEventListener(){},NativeVault:native?{course(){throw Error('The removed generator must not run')}}:undefined,SchoolPortal:{current:{id:'qa',name:'QA School'}}},document:{querySelectorAll:()=>[]},$ :get,esc:s=>s,staff:()=>role!=='teacher',state:{user:{role}},navigator:{onLine:true},offline:false,tab:'training',request:async()=>({manuals:[],versions:[],packages:[],signals:[],lessons:[]}),WeakMap,Set,Map,Date};
 vm.runInNewContext(source,ctx);await ctx.window.Formation.mount();return {ctx,get};
}
test('desktop and browser office open the library and offer ZIP/folder loading without a generator',async()=>{
 for(const role of ['admin','manager'])for(const native of [true,false]){
  const {get}=await formation(role,native);assert(get('#view').innerHTML.includes('Cargar curso'));assert(!/Crear curso|studio/.test(get('#view').innerHTML));assert.match(get('#trainingBody').innerHTML,/Biblioteca de la autoescuela/);
  get('#importPackage').onclick();assert.match(get('#trainingBody').innerHTML,/Cargar un curso ya preparado/);assert.match(get('#trainingBody').innerHTML,/webkitdirectory/);assert.match(get('#trainingBody').innerHTML,/application\/zip/);assert(!/Ollama|generador|studioFile/.test(get('#trainingBody').innerHTML));
 }
});
test('teachers can view the library but have no course upload controls',async()=>{
 const {get}=await formation('teacher',true);assert(!get('#view').innerHTML.includes('Cargar curso'));assert(!get('#trainingBody').innerHTML.includes('id="importPackage"'));assert(!get('#trainingBody').innerHTML.includes('id="newManual"'));
});
