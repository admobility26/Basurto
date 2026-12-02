'use strict';
(function installDemo(createDemo,signals){
 const data=createDemo();
 const params=new URLSearchParams(location.search);
 const user=data.teachers.find(t=>t.id===params.get("rol"))||data.office;
 const isStaff=user.role!=="teacher";
 let incidentRevision=1,cache=null;
 const error=(message,status=400)=>Object.assign(new Error(message),{status});
 const result=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
 const clone=value=>structuredClone(value);
 const now=()=>new Date().toISOString();
 const by=(arr,id)=>arr.find(x=>x.id===id&&!x.archived);
 const allowed=l=>isStaff||l.teacher_id===user.id;
 const activeLesson=id=>{const l=by(data.lessons,id);if(!l||!allowed(l))throw error("Clase no disponible",404);return l;};
 const storeRole=()=>({id:user.id,name:user.name,role:user.role,expires:Math.floor(Date.now()/1000)+28800,maintenance:false});
 const bootstrap=()=>({schoolId:data.school.id,user:storeRole(),csrf:"bideberri-demo",goals:data.goals,students:data.students.filter(s=>isStaff||s.teacher_id===user.id),lessons:data.lessons.filter(allowed),vehicles:data.vehicles,users:isStaff?[data.office,...data.teachers]:[user],vehicle_blocks:data.vehicle_blocks.filter(b=>b.active),incidents_revision:String(incidentRevision),server_time:now()});
 function requireStaff(){if(!isStaff)throw error("Esta operación corresponde a oficina",403);}
 function field(d,k,max=160){const v=String(d[k]||"").trim();if(!v||v.length>max)throw error("Revisa el campo "+k);return v;}
 function booking(d,old){
  const s=by(data.students,d.student_id),v=by(data.vehicles,d.vehicle_id);
  if(!s||!v||(!isStaff&&s.teacher_id!==user.id))throw error("Alumno o vehículo no disponible",403);
  const a=new Date(d.start),b=new Date(d.end);
  if(!Number.isFinite(+a)||!Number.isFinite(+b)||b<=a||b-a>480*60000)throw error("Horario no válido");
  const start=a.toISOString(),end=b.toISOString();
  if(data.lessons.some(l=>l.id!==old?.id&&!l.archived&&!["cancelled","absent"].includes(l.status)&&l.start<end&&l.end>start&&(l.student_id===s.id||l.teacher_id===s.teacher_id||l.vehicle_id===v.id)))throw error("Solape: profesor, alumno o vehículo ocupado",409);
  if(data.vehicle_blocks.some(l=>l.active&&l.vehicle_id===v.id&&l.start<end&&(!l.end||l.end>start)))throw error("Vehículo no disponible en ese horario",409);
  const row={id:old?.id||crypto.randomUUID(),student_id:s.id,teacher_id:s.teacher_id,vehicle_id:v.id,trailer_id:null,start,end,mode:["Pistas","Circulación"].includes(d.mode)?d.mode:"Circulación",status:"planned",version:(old?.version||0)+1,archived:false,ratings:null,note:"",next_goal:"",minutes:null};
  if(old)Object.assign(old,row);else data.lessons.push(row);
  return row.id;
 }
 const operations=new Map();
 function action(d){
  if(d.operation_id&&operations.has(d.operation_id))return operations.get(d.operation_id);
  let id=d.lesson_id||d.id;
  switch(d.action){
   case "book":id=booking(d);break;
   case "reschedule":{const l=activeLesson(d.lesson_id);if(l.status!=="planned"||l.version!==d.version)throw error("La clase ha cambiado",409);id=booking(d,l);break;}
   case "sheet":{const l=activeLesson(d.lesson_id);if(isStaff)throw error("La valoración corresponde al profesor",403);if(!["planned","completed"].includes(l.status)||l.version!==d.version)throw error("La ficha ha cambiado",409);const ratings=Object.fromEntries(Object.entries(d.ratings||{}).filter(([k,v])=>data.goals.includes(k)&&Number.isInteger(v)&&v>=1&&v<=4));if(!Object.keys(ratings).length)throw error("Valora al menos una habilidad");const minutes=Number(d.minutes);if(!Number.isFinite(minutes)||minutes<1||minutes>480)throw error("Duración inválida");Object.assign(l,{ratings,minutes,note:String(d.note||"").slice(0,600),next_goal:field(d,"next_goal",300),status:"completed",version:l.version+1,updated_at:now()});break;}
   case "status":{const l=activeLesson(d.lesson_id);if(l.version!==d.version||!["cancelled","absent"].includes(d.status))throw error("Estado inválido o desactualizado",409);l.status=d.status;l.version++;break;}
   case "student":{requireStaff();const t=by(data.teachers,d.teacher_id);if(!t)throw error("Selecciona un profesor");id=crypto.randomUUID();data.students.push({id,name:field(d,"name"),permit:field(d,"permit",20),teacher_id:t.id,archived:false,revision:"demo"});break;}
   case "vehicle":{requireStaff();const plate=field(d,"plate",20);if(data.vehicles.some(v=>v.plate===plate))throw error("Matrícula ya registrada",409);id=crypto.randomUUID();data.vehicles.push({id,name:field(d,"name"),plate,kind:field(d,"kind",20),archived:false});break;}
   case "incident":{const l=activeLesson(d.lesson_id);id=crypto.randomUUID();if(!["accident","breakdown","safety","other"].includes(d.category))throw error("Categoría inválida");const at=new Date(d.occurred_at);if(!Number.isFinite(+at))throw error("Fecha inválida");data.incidents.unshift({id,lesson_id:l.id,teacher_id:l.teacher_id,student_id:l.student_id,author_id:user.id,vehicle_label:by(data.vehicles,l.vehicle_id)?.name||"Vehículo",occurred_at:at.toISOString(),created_at:now(),category:d.category,status:"open",location:field(d,"location",200),description:field(d,"description",1500),measures:field(d,"measures",1000),version:1,updates:[]});incidentRevision++;break;}
   case "incident_update":{const i=data.incidents.find(i=>i.id===(d.incident_id||d.id)&&allowed(i));if(!i)throw error("Incidencia no disponible",404);const status=isStaff&&["open","review","closed"].includes(d.status)?d.status:i.status;i.updates.push({id:crypto.randomUUID(),author_id:user.id,note:field(d,"note",1000),status,created_at:now()});i.status=status;i.version++;incidentRevision++;break;}
   case "vehicle_block":{requireStaff();const v=by(data.vehicles,d.vehicle_id);if(!v)throw error("Vehículo no disponible");const a=new Date(d.start),b=d.end?new Date(d.end):null;if(!Number.isFinite(+a)||(b&&(!Number.isFinite(+b)||b<=a)))throw error("Periodo inválido");id=crypto.randomUUID();data.vehicle_blocks.push({id,vehicle_id:v.id,start:a.toISOString(),end:b?.toISOString()||null,kind:field(d,"kind",30),note:String(d.note||"").slice(0,1000),version:1,active:1});break;}
   default:throw error("Función reservada a la aplicación completa. La demo no modifica cuentas, archivos ni datos reales.",403);
  }
  const reply={id,ok:true};if(d.operation_id)operations.set(d.operation_id,reply);return reply;
 }
 const originalFetch=window.fetch.bind(window);
 window.fetch=async(input,options={})=>{
  const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,location.href);
  if(url.origin!==location.origin||!url.pathname.startsWith("/api/"))return originalFetch(input,options);
  const method=String(options.method||input?.method||"GET").toUpperCase();
  try{
   if(method==="GET"){
    if(url.pathname==="/api/config")return result({demo:true,setup:false,school:data.school});
    if(url.pathname==="/api/schools")return result({schools:[data.school]});
    if(url.pathname==="/api/bootstrap")return result(bootstrap());
    if(url.pathname==="/api/incidents"){const list=data.incidents.filter(allowed);const id=url.searchParams.get("id");if(id){const row=list.find(x=>x.id===id);if(!row)throw error("Incidencia no disponible",404);return result(row)}return result(list);}
    if(url.pathname==="/api/training")return result({signals,manuals:[],versions:[],lessons:[],packages:[],local_materials:[]});
    throw error("Recurso no incluido en la demostración",404);
   }
   if(method==="POST"&&url.pathname==="/api/action"){
    if(typeof options.body!=="string"||options.body.length>16000)throw error("Datos no válidos");
    return result(action(JSON.parse(options.body)));
   }
   if(method==="POST"&&url.pathname==="/api/logout")return result({ok:true});
   throw error("Operación desactivada en la demo. No se envían datos a ningún servidor.",403);
  }catch(e){return result({error:e.message||"Operación no disponible"},e.status||400);}
 };
 // Replace only the demo-origin persistence: all sample edits live in this tab.
 window.BrowserVault={init:async()=>{},read:async()=>cache&&clone(cache),write:async v=>{cache=clone(v)},clear:async()=>{cache=null}};
 const portal=window.SchoolPortal;
 portal.start=portal.choose=async()=>{portal.apply(data.school);return data.school};
 const routes=window.BasurtoRoutes,connect=routes.connect;
 routes.connect=async(...args)=>{const session=await connect(...args);return {...session,localKey:async()=>"demo-local-only",lock:null,publish:async()=>{throw error("Publicación desactivada en la demo",403)}}};
 const bar=document.createElement("section");bar.className="demo-toolbar";bar.setAttribute("aria-label","Controles de demostración");
 const left=document.createElement("div");const strong=document.createElement("strong");strong.textContent="DEMO · Autoescuela Bideberri";left.append(strong);const sub=document.createElement("small");sub.textContent="Datos ficticios · cambios temporales en esta pestaña. No introduzcas datos personales.";left.append(sub);bar.append(left);
 const label=document.createElement("label");label.textContent="Vista ";
 const roles=document.createElement("select");roles.setAttribute("aria-label","Cambiar vista de demostración");
 for(const u of [data.office,...data.teachers]){const opt=document.createElement("option");opt.value=u.id;opt.textContent=u.role==="manager"?"Gerencia":u.name;roles.append(opt)}
 roles.value=user.id;roles.onchange=()=>{const u=new URL(location.href);u.searchParams.set("rol",roles.value);location.assign(u.pathname+u.search)};
 label.append(roles);bar.append(label);
 const reset=document.createElement("button");reset.textContent="Restablecer demo";reset.onclick=()=>location.reload();bar.append(reset);
 const board=document.createElement("button");board.textContent="Ejemplo de pizarra";board.onclick=async()=>{try{if(window.BasurtoRoutes.active())await window.BasurtoRoutes.close();tab="training";render();let n=0;const timer=setInterval(()=>{const b=document.querySelector('[data-training-tab="routes"]');if(b){clearInterval(timer);b.click()}else if(++n>=50){clearInterval(timer);notify("Abre Formación → Recorridos y vídeos.")}},100)}catch(e){notify(e.message)}};bar.append(board);
 document.body.prepend(bar);
 // Make demo-only limitations visible, while retaining the original screens.
 const observer=new MutationObserver(()=>{const status=document.querySelector(".status-strip span");if(status&&status.textContent!=="● Entorno de demostración")status.textContent="● Entorno de demostración";});
 observer.observe(document.querySelector("#app"),{childList:true,subtree:true});
})(function createDemo(now=new Date()){
 const goals=["Preparación y mandos","Observación","Posición y trayectoria","Velocidad y control","Intersecciones","Señalización y maniobras","Seguridad y convivencia","Autonomía","Marcha atrás","Acoplamiento y desacoplamiento"];
 const school={id:"bideberri-demo",name:"Autoescuela Bideberri",logo:"/demo/logo.svg",cover:"",primary:"#22766b",secondary:"#193a48"};
 const teachers=["Maite Etxebarria","Jon López","Mikel García"].map((name,i)=>({id:"t"+i,name,username:"profesor"+(i+1)+"@example.invalid",role:"teacher",active:1,revision:"demo"}));
 const office={id:"office",name:"Nerea · Gerencia",username:"gerencia@example.invalid",role:"manager",active:1,revision:"demo"};
 const names=["Ane Ruiz Martín","Iker Fernández Bilbao","Leire Soto Gómez","Unai Pérez López","Nora Martínez Aguirre","Asier González Vega","June Torres Alonso","Oihan Martín Vega","Irati Romero Díaz","Aimar Castro Gil","Malen Pérez Soto","Eneko Ramos Martín"];
 const students=names.map((name,i)=>({id:"s"+i,name,permit:"B",teacher_id:teachers[i%3].id,revision:"demo",archived:false}));
 const vehicles=["Toyota Yaris","SEAT Ibiza","Renault Clio"].map((name,i)=>({id:"v"+i,name,plate:"DEMO-"+String(i+1).padStart(2,"0"),kind:"car",archived:false}));
 const time=(d,h,m=0)=>{const x=new Date(now);x.setDate(x.getDate()+d);x.setHours(h,m,0,0);return x.toISOString()};
 const lessons=[];
 for(let d=-28;d<=6;d++){
  const day=new Date(now);day.setDate(day.getDate()+d);
  if(day.getDay()===0||day.getDay()===6){if(d!==0)continue}
  for(let t=0;t<3;t++)for(let slot=0;slot<3;slot++){
   const index=t+3*((d+28+slot)%4),h=[9,11,16][slot],start=time(d,h,t*5),end=time(d,h,t*5+45);
   const completed=new Date(end)<=now;
   const level=Math.min(4,Math.max(1,1+Math.floor((d+28)/10)+(index===1?1:index===2?-1:0)));
   const ratings=completed?{"Preparación y mandos":Math.min(4,level+1),"Observación":level,"Posición y trayectoria":level,"Velocidad y control":Math.min(4,level+1),"Intersecciones":Math.max(1,level-1),"Señalización y maniobras":level}:null;
   lessons.push({id:"l"+d+"_"+t+"_"+slot,student_id:students[index].id,teacher_id:teachers[t].id,vehicle_id:vehicles[t].id,trailer_id:null,start,end,mode:slot===0?"Pistas":"Circulación",status:completed?"completed":"planned",version:1,archived:false,ratings,note:completed?(level>=3?"Buena coordinación y control. Conviene anticipar más en intersecciones.":"Mejora progresiva del manejo. Reforzar observación y coordinación."):"",next_goal:completed?(level>=3?"Practicar prioridades y conducción autónoma.":"Reforzar observación y preparación del vehículo."):"",minutes:completed?45:null,updated_at:completed?end:null});
  }
 }
 const past=lessons.filter(l=>l.status==="completed");
 const incidents=[{id:"inc1",lesson:past.findLast(l=>l.vehicle_id==="v1"),category:"breakdown",status:"review",location:"Pista de prácticas",description:"Aviso de presión de neumáticos durante la comprobación previa.",measures:"Clase interrumpida para verificar la presión. Oficina informada.",note:"Revisión programada con taller."},{id:"inc2",lesson:past.findLast(l=>l.vehicle_id==="v0"),category:"breakdown",status:"closed",location:"Zona de prácticas",description:"Luz de cruce izquierda sin funcionamiento.",measures:"Vehículo revisado antes de volver al servicio.",note:"Bombilla sustituida. Funcionamiento comprobado."},{id:"inc3",lesson:past.findLast(l=>l.vehicle_id==="v2"),category:"other",status:"open",location:"Aparcamiento del centro",description:"Limpieza interior necesaria tras la última clase.",measures:"Comunicado al responsable del vehículo.",note:"Limpieza prevista al finalizar la jornada."}].map(x=>({id:x.id,lesson_id:x.lesson.id,teacher_id:x.lesson.teacher_id,student_id:x.lesson.student_id,author_id:x.lesson.teacher_id,vehicle_label:vehicles.find(v=>v.id===x.lesson.vehicle_id).name,occurred_at:x.lesson.start,created_at:x.lesson.end,category:x.category,status:x.status,location:x.location,description:x.description,measures:x.measures,version:1,updates:[{id:x.id+"-update",author_id:office.id,note:x.note,status:x.status,created_at:x.lesson.end}]}));
 // An actual availability block after the last scheduled class; never overlaps a seed reservation.
 const vehicle_blocks=[{id:"block1",vehicle_id:"v1",start:time(1,18),end:time(1,19),kind:"maintenance",note:"Revisión periódica de neumáticos",version:1,active:1}];
 return {school,goals,teachers,office,students,vehicles,lessons,incidents,vehicle_blocks};
},[{"code":"P-2","name":"Intersección con prioridad de la derecha","meaning":"Peligro por la proximidad de una intersección en la que rige la regla general de prioridad de paso.","category":"Advertencia de peligro","image":"/signs/P-2.png","id":"demo-P-2","builtin_image":"/signs/P-2.png","published":1,"owner_id":"office","revision":"demo"},{"code":"P-4","name":"Glorieta","meaning":"Peligro por la proximidad de una glorieta con circulación en el sentido indicado por las flechas.","category":"Advertencia de peligro","image":"/signs/P-4.png","id":"demo-P-4","builtin_image":"/signs/P-4.png","published":1,"owner_id":"office","revision":"demo"},{"code":"R-1","name":"Ceda el paso","meaning":"Obligación para todo conductor de ceder el paso en la próxima intersección a los vehículos que circulen por la vía a la que se aproxime o al carril al que pretende incorporarse.","category":"Prioridad y prohibición de entrada","image":"/signs/R-1.png","id":"demo-R-1","builtin_image":"/signs/R-1.png","published":1,"owner_id":"office","revision":"demo"},{"code":"R-2","name":"Detención obligatoria o stop","meaning":"Obligación para todo conductor de detener su vehículo ante la próxima línea de detención o, si no existe, inmediatamente antes de la intersección, y ceder el paso en ella a los vehículos que circulen por la vía a la que se aproxime.","category":"Prioridad y prohibición de entrada","image":"/signs/R-2.png","id":"demo-R-2","builtin_image":"/signs/R-2.png","published":1,"owner_id":"office","revision":"demo"},{"code":"R-301","name":"Velocidad máxima","meaning":"Prohibición de circular a velocidad superior, expresada en kilómetros por hora, a la indicada en la señal. Obliga desde el lugar en que esté situada hasta la próxima señal «Fin de limitación de velocidad», de «Fin de prohibiciones» u otra de «Velocidad máxima», salvo que esté colocada en el mismo poste que una señal de advertencia de peligro o en el mismo panel que esta, en cuyo caso la prohibición finaliza cuando termine el peligro señalado. Situada en una vía sin prioridad, deja de tener vigencia al salir de una intersección con una vía con prioridad. Si el límite indicado por la señal coincide con la velocidad máxima permitida para el tipo de vía, recuerda de forma genérica la prohibición de superarla.","category":"Obligación","image":"/signs/R-301.png","id":"demo-R-301","builtin_image":"/signs/R-301.png","published":1,"owner_id":"office","revision":"demo"}]);
