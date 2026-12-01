import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {build} from 'esbuild';

// Exercise the real component handlers and reducer without a map or native dialogs.
async function mountBoard(premium=false,{empty=false,removeFails=false}={}){
 const entry=`modules/routes/src/${premium?'premium/':''}DidacticBoard.jsx`;
 const built=await build({entryPoints:[entry],bundle:true,format:'cjs',write:false,plugins:[{name:'board-test-boundaries',setup(b){
  b.onResolve({filter:/.*/},a=>{
   if(a.kind==='entry-point'||a.path==='./boardModel.js')return;
   if(a.path==='react'||a.path==='react-dom')return {path:a.path,external:true};
   return {path:a.path,namespace:'board-stub'};
  });
  b.onLoad({filter:/.*/,namespace:'board-stub'},()=>({contents:`export default ()=>null;export const registerAutosave=()=>()=>{},writeChanged=()=>{},BOARD_DRAFT_KEY='board-draft',reportAutosave=()=>{},boardMediaFile=()=>{},startBoardRecording=()=>{},exportBoard=()=>{};`}));
 }}]});
 const slots=[];let cursor=0,tree,closed=0;
 const hooks={createElement:(type,props,...children)=>({type,props:{...props,children:children.flat(Infinity)}}),Fragment:'fragment',useEffect(){},useLayoutEffect(){},useRef(value){const n=cursor++;return slots[n]??={current:value};},useState(value){const n=cursor++;slots[n]??={kind:'state',value:typeof value==='function'?value():value};return [slots[n].value,next=>{slots[n].value=typeof next==='function'?next(slots[n].value):next;}];},useReducer(reducer,value,init){const n=cursor++;slots[n]??={kind:'reducer',value:init?init(value):value};return [slots[n].value,action=>{slots[n].value=reducer(slots[n].value,action);}];}};
 const storage=new Map([['board-draft','temporary draft'],['saved-case','saved explanation']]);
 const module={exports:{}};
 const ctx=vm.createContext({module,exports:module.exports,require:name=>name==='react'?hooks:{createPortal:node=>node},structuredClone,crypto,document:{body:{}},window:{basurtoCanCreateVideos:false,elorrietaDesktop:true},URL,cancelAnimationFrame(){},confirm(){throw Error('Native confirmation must not be used');},localStorage:{getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem(k){if(removeFails)throw Error('No se pudo actualizar el almacenamiento');storage.delete(k);}}});
 vm.runInContext(built.outputFiles[0].text,ctx);
 const items=empty?[]:[{id:'route',type:'route',points:[[0,0],[.001,.001]],color:'#f3b73e'}];
 const document={steps:[{id:'step-1',name:'',question:'',answer:'',items},{id:'step-2',name:'',question:'',answer:'',items:structuredClone(items)}],activeStep:0};
 const props={seed:{document},language:'es',catalog:[],arrows:[],defaultDraft:{},signalDefinition:()=>({name:'Señal'}),onClose:()=>closed++};
 const render=()=>{cursor=0;tree=module.exports.default(props);return tree;};
 const text=node=>node==null?'':typeof node==='object'?(node.props?.children||[]).map(text).join(''):String(node);
 const nodes=node=>node&&typeof node==='object'?[node,...(node.props?.children||[]).flatMap(nodes)]:[];
 const button=label=>{const found=nodes(tree).find(n=>n.type==='button'&&text(n)===label);assert(found,'Missing button '+label);return found;};
 const click=label=>{const b=button(label);assert(!b.props.disabled,'Disabled button '+label);b.props.onClick();render();};
 render();return {click,button,storage,get state(){return slots.find(s=>s.kind==='reducer').value;},get closed(){return closed;},get text(){return text(tree);}};
}
for(const premium of [false,true]){
 test(`${premium?'GPX':'basic'} board can cancel, clear, undo and exit when native confirm is unavailable`,async()=>{
  const board=await mountBoard(premium);const original=JSON.stringify(board.state.steps);
  board.click('Limpiar pizarra');assert.match(board.text,/Se quitarán los elementos del paso actual/);assert.equal(JSON.stringify(board.state.steps),original);
  board.click('Cancelar');assert.equal(JSON.stringify(board.state.steps),original);
  board.click('Limpiar pizarra');board.click('Limpiar');assert.equal(board.state.items.length,0);assert.equal(board.state.steps[1].items.length,1);assert.equal(board.storage.get('saved-case'),'saved explanation');
  board.click('Deshacer');assert.equal(JSON.stringify(board.state.steps),original);
  board.click('Salir de pizarra');assert.equal(board.closed,0);board.click('Cancelar');assert.equal(board.storage.get('board-draft'),'temporary draft');
  board.click('Salir de pizarra');board.click('Salir');assert.equal(board.closed,1);assert.equal(board.storage.has('board-draft'),false);assert.equal(board.storage.get('saved-case'),'saved explanation');
 });
 test(`${premium?'GPX':'basic'} board reports a draft-removal failure and does not close`,async()=>{
  const board=await mountBoard(premium,{removeFails:true});board.click('Salir de pizarra');board.click('Salir');assert.equal(board.closed,0);assert.equal(board.storage.get('board-draft'),'temporary draft');assert.match(board.text,/No se pudo actualizar el almacenamiento/);board.click('Cancelar');
 });
}
