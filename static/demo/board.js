'use strict';
(function installDemoBoard(){
 const schoolName="Autoescuela Bideberri";
 // Illustrative exercise on the original map canvas, not an assertion about an actual junction.
 const c=[-2.934,43.263],view={center:c,zoom:18,bearing:0,pitch:0};
 const position=(x,y)=>[c[0]+x*.00001,c[1]+y*.00001];
 const vehicle=(id,x,y,angle,color,label)=>({id,type:"vehicle",vehicleType:"car",coordinates:position(x,y),angle,size:48,color,label,duration:10,visibility:false,visibilityAngle:70});
 const note=(id,x,y,title,description)=>({id,type:"note",coordinates:position(x,y),title,description,color:"#22766b"});
 const doc={activeStep:0,steps:[
 {id:"approach",name:"1 · Aproximación",question:"¿Qué debemos comprobar antes de llegar al cruce?",answer:"Observar la señalización y el entorno; adaptar la velocidad y estar preparados para detenernos.",items:[vehicle("a",0,-9,0,"#2877a8","A"),vehicle("b",-11,0,90,"#e0a13c","B"),note("n",-7,-10,"Observación","Ejercicio esquemático. Las posiciones son ilustrativas y no reproducen la prioridad de una vía real.")]},
 {id:"priority",name:"2 · Prioridad y visibilidad",question:"¿Podemos avanzar si no tenemos visibilidad suficiente?",answer:"No. Reducir la velocidad y, si hace falta, detenerse para ceder el paso sin interferir.",items:[vehicle("a",0,-5,0,"#2877a8","A"),vehicle("b",-5,0,90,"#e0a13c","B"),note("n",7,-5,"Ceder el paso","Comprobar ambos sentidos antes de avanzar.")]},
 {id:"cross",name:"3 · Reanudar la marcha",question:"¿Cuándo podemos continuar?",answer:"Cuando la maniobra pueda realizarse con seguridad y sin obligar a otros usuarios a cambiar su velocidad o trayectoria.",items:[vehicle("a",0,6,0,"#2877a8","A"),{id:"arrow",type:"arrow",points:[position(0,-5),position(0,7)],color:"#22766b",width:5,opacity:1},note("n",7,3,"Cruce seguro","Mantener la observación durante toda la maniobra.")]}
 ]};
 const entry={id:"demo-ceda-paso",name:"Ceda el paso · Observación y prioridad",updatedAt:new Date().toISOString(),view,document:doc};
 const unavailable=async()=>{throw Error("La importación y exportación de archivos no está disponible en esta demo pública.")};
 const old=window.RutasLocalVault;
 window.RutasLocalVault={...old,has:async()=>true,unlock:async user=>{
  const local=new Map([["basurto-routes-language","es"],["basurto-routes-board-cases",JSON.stringify([entry])],["basurto-routes-board-autosave",JSON.stringify({version:1,document:doc,caseName:entry.name,caseId:entry.id,view,tool:"pointer",group:"explain"})]]);
  const session=new Map(),records=new Map(),handles=new Map();
  const key=(n,i)=>n+"\u0000"+i;
  const vault={userId:user.id,local,session,pending:false,error:null,flush:async()=>{},lock:async()=>{},get:async(n,i)=>structuredClone(records.get(key(n,i))),all:async n=>[...records].filter(([k])=>k.startsWith(n+"\u0000")).map(([,v])=>structuredClone(v)),put:async(n,i,v)=>{records.set(key(n,i),structuredClone(v))},batch:async ops=>{for(const o of ops){if(o.type==="clear"){for(const k of [...records.keys()])if(k.startsWith(o.namespace+"\u0000"))records.delete(k)}else if(o.type==="delete")records.delete(key(o.namespace,o.id));else records.set(key(o.namespace,o.id),structuredClone(o.value))}},setItem:(kind,k,v)=>(kind==="local"?local:session).set(String(k),String(v)),removeItem:(kind,k)=>(kind==="local"?local:session).delete(String(k)),handleGet:k=>handles.get(k),handlePut:(k,v)=>handles.set(k,v),saveVideo:unavailable,loadVideo:async()=>null,readVideoRange:unavailable,removeVideo:async()=>{},encodeBackup:unavailable,decodeBackup:unavailable,claimLegacy:unavailable,changePassword:unavailable};
  return vault;
 }};
 // The existing Workspace opens in Videos. Open its existing editor once; the original
 // App detects the preloaded board recovery document and opens its real DidacticBoard.
 let opened=false;const watch=new MutationObserver(()=>{if(opened)return;const b=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Trazada y pizarra");if(b){opened=true;watch.disconnect();b.click()}});
 watch.observe(document.getElementById("root"),{childList:true,subtree:true});
 document.title=schoolName+" · Pizarra didáctica";
})();
