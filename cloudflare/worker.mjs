import {BackupJobs} from './backup-jobs.mjs';
import {Backups} from './backups.mjs';
import {AccessLinks} from './access-links.mjs';
import {Schools,DEFAULT_SCHOOL,officeName,publicSchool,authorizePlatformOwner,subscriptionActive} from './schools.mjs';
import {Packages} from './packages.mjs';
import { DurableObject } from 'cloudflare:workers';
import { Store, Problem, same } from './store.mjs';
import { SCHEMA } from './schema.mjs';
import { Training, validateUpload } from './training.mjs';
const headers={
 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; frame-src 'self'; worker-src 'self'; font-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
 'Permissions-Policy':'camera=(), microphone=(self), geolocation=()','Strict-Transport-Security':'max-age=31536000'
};
const json=(data,status=200,cookie)=>new Response(JSON.stringify(data),{status,headers:{...headers,'Content-Type':'application/json; charset=utf-8',...(cookie?{'Set-Cookie':cookie}:{})}});
function cookie(token,request,expired=false){return 'basurto='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+(expired?'0':'28800')+(new URL(request.url).protocol==='https:'?'; Secure':'')}
export class BasurtoOffice extends DurableObject {
 constructor(ctx,env){super(ctx,env);this.ctx=ctx;this.env=env;const sql=ctx.storage.sql;
  ctx.storage.transactionSync(()=>{sql.exec(SCHEMA);sql.exec('CREATE TABLE IF NOT EXISTS request_limits(key TEXT PRIMARY KEY, count INTEGER NOT NULL, until REAL NOT NULL)')});
  this.store=new Store({all:(q,...p)=>sql.exec(q,...p).toArray(),run:(q,...p)=>{sql.exec(q,...p).toArray()},tx:fn=>ctx.storage.transactionSync(fn)},env);
  this.backups=new Backups(this.store,env);this.backupJobs=new BackupJobs(this.store,env);this.accessLinks=new AccessLinks(this.store);this.schools=new Schools(this.store);this.schoolConfig={...DEFAULT_SCHOOL,keyHash:''};
  this.training=new Training(this.store);this.training.initialize();this.packages=new Packages(this.store,env,ctx);this.packages.guard=()=>this.requireAvailable();
 }
 requireAvailable(){if(this.backupJobs.isRestoring())throw new Problem('Restauración en curso. Conserva tus cambios pendientes y espera a que mantenimiento termine.',503)}
 async scheduleBackupAlarm(){const old=await this.ctx.storage.getAlarm(),next=Date.now()+1000;if(!old||old>next)await this.ctx.storage.setAlarm(next)}
 async backupSchool(school,actor='system'){const job=await this.backupJobs.begin(school,actor);await this.scheduleBackupAlarm();return {job}}
 async backupList(school){return {copies:await this.backups.list(school),job:this.backupJobs.latest(school)}}
 async restoreSchool(school,key,confirmation,actor){const job=await this.backupJobs.begin(school,actor,{key,confirmation});await this.scheduleBackupAlarm();return {job}}
 async retryBackup(school,id){const job=this.backupJobs.retry(school,id);await this.scheduleBackupAlarm();return {job}}
 async scheduledBackups(){const ns=this.env.LOCAL_DEVELOPMENT==='true'?this.env.OFFICE:this.env.OFFICE.jurisdiction('eu');for(const c of this.schools.list()){try{if(c.id==='basurto')await this.backupSchool(c.id);else await ns.get(ns.idFromName(officeName(c.id))).backupSchool(c.id)}catch{this.store.run('INSERT INTO audit(actor,action,entity,at) VALUES(?,?,?,?)','system','backup_failed',c.id,new Date().toISOString())}}}
 issueInitialInvite(identity,data){try{this.requireAvailable();return {value:this.accessLinks.issue(identity,data,true)}}catch(e){return {error:e instanceof Problem?e.message:'No se pudo crear el enlace',status:e instanceof Problem?e.status:500}}}
 recoverAdministrator(identity,registeredEmail){try{this.requireAvailable();return {value:this.accessLinks.issueAdministrator(identity,registeredEmail)}}catch(e){return {error:e instanceof Problem?e.message:'No se pudo crear el enlace',status:e instanceof Problem?e.status:500}}}
 hasSchoolAdministrator(){return Boolean(this.store.one("SELECT 1 FROM users WHERE role IN ('admin','manager') AND substr(id,1,9)!='platform_'"))}
 courseIds(){return this.store.all("SELECT id FROM course_packages WHERE status!='deleted'").map(r=>r.id)}
 maintenanceSession(identity,school){return this.store.maintenanceSession(identity,school)}
 school(id,full=false){const c=this.schools.get(id);if(!c||full)return c;const {logo,cover,...rest}=c;return rest}
 configureSchool(config){this.schoolConfig={...this.schoolConfig,...config};this.packages.schoolId=config.id;if(config.id!=='basurto')this.store.env={...this.env,ADMIN_EMAIL:config.adminEmail,ADMIN_ACTIVATION_HASH:config.activationHash,ADMIN_ACTIVATION_EXPIRES:config.activationExpires,ADMIN_RECOVERY_HASH:null};}
 async fetch(request){try{
  const url=new URL(request.url),path=url.pathname,store=this.store;if(!path.startsWith('/api/schools'))this.requireAvailable();
  if(request.method==='GET'&&path==='/api/schools')return json({schools:this.schools.list()});
  if(request.method==='GET'&&path==='/api/config')return json({demo:false,setup:store.setupAvailable(),school:publicSchool(this.schoolConfig)});
  const token=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('basurto='))?.slice(8)||'';
  if(request.method==='GET'){
   const user=store.authenticate(token);
   if(path==='/api/schools/security'){authorizePlatformOwner(store,user);return json({enabled:store.mfa.status(user.id)})}
   if(path==='/api/schools/subscriptions'){authorizePlatformOwner(store,user);return json({schools:this.schools.subscriptions(user)})}
   if(path==='/api/bootstrap')return json({...store.bootstrap(user),schoolId:this.schoolConfig.id});
   if(path==='/api/training')return json({...this.training.data(user),packages:this.packages.list(user)});
   if(path==='/api/training/course')return json(this.training.course(user,url.searchParams.get('version')));
   if(path==='/api/training/lesson')return json(this.training.lesson(user,url.searchParams.get('id')));
   if(path==='/api/training/presentation')return json(this.training.presentation(user,url.searchParams.get('id'),url.searchParams.get('signals')?.split(',')));
   if(path==='/api/training/file'){
    const asset=this.training.file(user,url.searchParams.get('id'));
    const object=await this.env.TRAINING_FILES.get(asset.object_key,{range:request.headers});
    if(!object)throw new Problem('Archivo no encontrado',404);
    const h={...headers,'Content-Type':asset.mime,'Content-Disposition':'inline; filename="'+asset.filename.replace(/[^a-zA-Z0-9._-]/g,'_')+'"','Accept-Ranges':'bytes','Content-Length':String(object.range?.length??object.size),'Content-Security-Policy':"default-src 'none'; frame-ancestors 'self'; sandbox"};
    if(object.range)h['Content-Range']=`bytes ${object.range.offset}-${object.range.offset+object.range.length-1}/${object.size}`;
    return new Response(object.body,{status:object.range?206:200,headers:h});
   }
   if(path==='/api/incidents')return json(store.incidents(user,url.searchParams.get('id')));
   throw new Problem('No encontrado',404);
  }
  if(request.method!=='POST')throw new Problem('Método no permitido',405);
  if(request.headers.get('Origin')!==url.origin)throw new Problem('Origen no permitido',403);
  if(path==='/api/training/package-file'){const user=store.authenticate(token);if(!same(request.headers.get('X-CSRF-Token')||'',user.csrf))throw new Problem('Sesión no válida',403);return json(await this.packages.upload(user,request,url));}
  if(path==='/api/training/upload')return await this.upload(request,token);
  if(request.headers.get('Content-Type')?.split(';')[0]!=='application/json')throw new Problem('Formato inválido',415);
  const bodyLimit=path==='/api/schools/manage'?1800000:path==='/api/training/action'?1048576:16000;
  if(Number(request.headers.get('Content-Length'))>bodyLimit)throw new Problem('Solicitud demasiado grande',413);
  const reader=request.body?.getReader();if(!reader)throw new Problem('Solicitud inválida');let size=0,chunks=[];
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>bodyLimit){await reader.cancel();throw new Problem('Solicitud demasiado grande',413)}chunks.push(value)}
  let data;try{data=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{throw new Problem('Solicitud inválida')}
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Problem('Solicitud inválida');if(!path.startsWith('/api/schools'))this.requireAvailable();
  // Rate limit anonymous expensive auth without keeping plaintext network identifiers.
  if(path==='/api/login'||path==='/api/setup'||path==='/api/recover'||path==='/api/school-enter'||path==='/api/schools/maintenance'||path==='/api/access-accept'){
   const {digest}=await import('./store.mjs');const key=digest((request.headers.get('CF-Connecting-IP')||'local')+':'+path),now=Date.now()/1000;
   store.run('DELETE FROM request_limits WHERE until<?',now);
   const row=store.one('SELECT * FROM request_limits WHERE key=?',key);
   if(row&&row.count>=20)throw new Problem('Demasiados intentos. Espera 15 minutos.',429);
   store.run('INSERT OR REPLACE INTO request_limits VALUES(?,?,?)',key,(row?.count||0)+1,row?.until||now+900);
   if(path==='/api/schools/maintenance'){
    const config=this.schools.get(data.mode==='subscriptions'?'basurto':data.school);if(!config)throw new Problem('Autoescuela no disponible',404);
    const ownerSession=store.login({...data,role:'admin'});
    try{const owner=authorizePlatformOwner(store,store.authenticate(ownerSession.token));if(data.mode==='subscriptions'){const session=store.session(owner.id);return json({platform:true,csrf:session.csrf},200,cookie(session.token,request));}if(!subscriptionActive(config))throw new Problem('El centro tiene el uso suspendido. Reactívalo desde Suscripciones.',423);const ns=this.env.LOCAL_DEVELOPMENT==='true'?this.env.OFFICE:this.env.OFFICE.jurisdiction('eu');const target=ns.get(ns.idFromName(officeName(config.id)));const session=config.id==='basurto'?store.session(owner.id):await target.maintenanceSession(owner,config.id);store.run('INSERT INTO audit(actor,action,entity,at) VALUES(?,?,?,?)',owner.id,'platform_maintenance_open',config.id,new Date().toISOString());return json({school:publicSchool(config),csrf:session.csrf},200,cookie(session.token,request));}finally{store.logout(ownerSession.token)}
   }
   if(path==='/api/access-accept')return json(this.accessLinks.accept(data));
   if(path==='/api/school-enter')return json(this.schools.grant(this.schoolConfig,data.key));
   // Personal credentials and school-specific storage authorize login; legacy school keys remain compatible.
   if(path==='/api/recover')return json(store.recover(data),200,cookie('',request,true));
   const session=path==='/api/setup'?store.activate(data):store.login(data);
   return json({csrf:session.csrf},200,cookie(session.token,request));
  }
  const user=store.authenticate(token);
  if(!same(request.headers.get('X-CSRF-Token')||'',user.csrf))throw new Problem('Sesión no válida',403);
  if(path==='/api/schools/backups'){authorizePlatformOwner(store,user);const c=this.schools.get(data.id);if(!c)throw new Problem('Centro no disponible');const ns=this.env.LOCAL_DEVELOPMENT==='true'?this.env.OFFICE:this.env.OFFICE.jurisdiction('eu'),target=c.id==='basurto'?this:ns.get(ns.idFromName(officeName(c.id)));if(data.action==='create')return json(await target.backupSchool(c.id,user.id));if(data.action==='list')return json(await target.backupList(c.id));if(data.action==='retry')return json(await target.retryBackup(c.id,data.job));if(data.action==='restore'){const limitKey='restore:'+user.id,now=Date.now()/1000,row=store.one('SELECT * FROM request_limits WHERE key=?',limitKey);if(row&&row.until>now&&row.count>=5)throw new Problem('Espera 15 minutos antes de reintentar',429);store.run('INSERT OR REPLACE INTO request_limits VALUES(?,?,?)',limitKey,row&&row.until>now?row.count+1:1,now+900);store.mfa.password(user.id,data.password);if(store.mfa.status(user.id))store.mfa.check(user.id,data.otp);store.run('DELETE FROM request_limits WHERE key=?',limitKey);return json(await target.restoreSchool(c.id,data.key,data.confirmation,user.id))}throw new Problem('Operación no válida');}
  if(path==='/api/schools/security'){authorizePlatformOwner(store,user);const key='mfa:'+user.id,now=Date.now()/1000;const attempts=store.one('SELECT * FROM request_limits WHERE key=?',key);if(attempts&&attempts.until>now&&attempts.count>=5)throw new Problem('Espera 15 minutos antes de reintentar',429);store.run('INSERT OR REPLACE INTO request_limits VALUES(?,?,?)',key,attempts&&attempts.until>now?attempts.count+1:1,now+900);let result;if(data.action==='begin')result=store.mfa.begin(user,data.password);else if(data.action==='enable')result=store.mfa.enable(user,data.otp);else if(data.action==='disable')result=store.mfa.disable(user,data.password,data.otp);else throw new Problem('Operación no válida');store.run('DELETE FROM request_limits WHERE key=?',key);return json(result);}
  if(path==='/api/access-link')return json(this.accessLinks.issue(user,data));
  if(path==='/api/schools/invite'){
   authorizePlatformOwner(store,user);const config=this.schools.get(data.id);
   if(!config||(config.id==='basurto'&&!['invite','administrator'].includes(data.purpose)))throw new Problem('Selecciona un centro válido',400);
   if(!subscriptionActive(config))throw new Problem('Reactiva el centro antes de gestionar sus accesos',409);
   const ns=this.env.LOCAL_DEVELOPMENT==='true'?this.env.OFFICE:this.env.OFFICE.jurisdiction('eu'),target=config.id==='basurto'?this:ns.get(ns.idFromName(officeName(config.id)));
   const outcome=data.purpose==='administrator'
    ?await target.recoverAdministrator({id:user.id},config.id==='basurto'?this.env.ADMIN_EMAIL:config.adminEmail)
    :await target.issueInitialInvite({id:user.id},{email:data.email,purpose:data.purpose,name:data.name});
   return outcome.error?json({error:outcome.error},outcome.status):json({...outcome.value,schoolName:config.name});
  }
  if(path==='/api/schools/subscriptions')return this.ctx.blockConcurrencyWhile(async()=>{try{
   authorizePlatformOwner(store,user);const config=this.schools.get(data.id);if(!config)throw new Problem('Autoescuela no disponible',404);if(data.action==='renewActivation'){if(config.id==='basurto')throw new Problem('La cuenta de la plataforma ya está activada',409);const ns=this.env.LOCAL_DEVELOPMENT==='true'?this.env.OFFICE:this.env.OFFICE.jurisdiction('eu');if(await ns.get(ns.idFromName(officeName(config.id))).hasSchoolAdministrator())throw new Problem('Este centro ya tiene administración activada. La renovación no cambia contraseñas existentes.',409);return json(this.schools.renewActivation(user,data));}if(!['active','suspended','cancelled'].includes(data.status))throw new Problem('Estado no válido');if(data.revision!==(config.subscription?.revision||0))throw new Problem('La suscripción ha cambiado. Actualiza el panel.',409);
   const ns=this.env.LOCAL_DEVELOPMENT==='true'?this.env.OFFICE:this.env.OFFICE.jurisdiction('eu');const ids=data.id==='basurto'?this.courseIds():await ns.get(ns.idFromName(officeName(data.id))).courseIds();const keys=['schools/blocked/'+config.id,...ids.map(id=>'courses/blocked/'+id)];
   for(const key of keys){if(data.status==='active')await this.env.TRAINING_FILES.delete(key);else await this.env.TRAINING_FILES.put(key,'blocked');}
   return json(this.schools.changeSubscription(user,data));
   }catch(e){return json({error:e instanceof Problem?e.message:'No se pudo completar la operación'},e instanceof Problem?e.status:500)}
  });
  if(path==='/api/schools/manage'){authorizePlatformOwner(store,user);if(this.schoolConfig.id!=='basurto')throw new Problem('Gestión central no disponible',403);return json(this.schools.save(user,data));}
  if(path==='/api/logout'||path==='/api/schools/logout'){store.logout(token);return json({ok:true},200,cookie('',request,true))}
  if(path==='/api/training/action'){const result=typeof data.action==='string'&&data.action.startsWith('package_')?await this.ctx.blockConcurrencyWhile(()=>this.packages.action(user,data)):this.training.mutate(user,data);await this.cleanupTrainingFiles();return json(result);}
  if(path==='/api/action')return json(store.mutate(user,data));
  throw new Problem('No encontrado',404);
 }catch(e){return json({error:e instanceof Problem?e.message:'No se pudo completar la operación. Inténtalo de nuevo.'},e instanceof Problem?e.status:500)}}
 async cleanupTrainingFiles(){if(this.backupJobs.current())return;const rows=this.store.all('SELECT object_key FROM training_asset_deletions LIMIT 100');if(!rows.length)return;
  await this.ctx.storage.setAlarm(Date.now()+60000);
  for(const row of rows){try{await this.env.TRAINING_FILES.delete(row.object_key);this.store.run('DELETE FROM training_asset_deletions WHERE object_key=?',row.object_key)}catch{break}}
 }
 async alarm(){if(this.backupJobs.hasWork()){await this.ctx.storage.setAlarm(Date.now()+30000);await this.backupJobs.advance();if(this.backupJobs.hasWork())await this.scheduleBackupAlarm();else await this.cleanupTrainingFiles()}else await this.cleanupTrainingFiles()}
 async upload(request,token){
  let user=this.store.authenticate(token);
  if(!same(request.headers.get('X-CSRF-Token')||'',user.csrf))throw new Problem('Sesión no válida',403);
  const mime=request.headers.get('Content-Type')?.split(';')[0];
  if(!['application/pdf','image/png','image/jpeg','image/webp'].includes(mime))throw new Problem('Formato no admitido',415);
  if(mime==='application/pdf'&&user.role==='teacher')throw new Problem('Solo oficina sube manuales',403);
  const limit=mime==='application/pdf'?25*1024*1024:5*1024*1024;
  if(Number(request.headers.get('Content-Length'))>limit)throw new Problem('El archivo supera el tamaño permitido',413);
  const reader=request.body?.getReader();if(!reader)throw new Problem('Archivo vacío');let size=0;const chunks=[];
  while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>limit){await reader.cancel();throw new Problem('El archivo supera el tamaño permitido',413)}chunks.push(value)}
  const bytes=Buffer.concat(chunks);const kind=validateUpload(mime,bytes);user=this.store.authenticate(token);
  const since=new Date(Date.now()-86400000).toISOString();
  const usage=this.store.one('SELECT COUNT(*) AS n,COALESCE(SUM(size),0) AS size FROM training_assets WHERE owner_id=? AND created_at>?',user.id,since);
  if(usage.n>=100||usage.size+size>200*1024*1024)throw new Problem('Límite diario de archivos alcanzado',429);
  const assetId=crypto.randomUUID(),key='formation/assets/'+assetId;
  let filename='archivo';try{filename=decodeURIComponent(request.headers.get('X-File-Name')||'archivo').slice(0,160)}catch{}
  await this.env.TRAINING_FILES.put(key,bytes,{httpMetadata:{contentType:mime}});
  try{this.requireAvailable();user=this.store.authenticate(token);this.store.run('INSERT INTO training_assets VALUES(?,?,?,?,?,?,?,?)',assetId,user.id,kind,mime,size,filename,key,new Date().toISOString())}catch(e){await this.env.TRAINING_FILES.delete(key);throw e}
  return json({id:assetId,filename,size,kind},201);
 }

}
export default {async scheduled(event,env,ctx){const ns=env.LOCAL_DEVELOPMENT==='true'?env.OFFICE:env.OFFICE.jurisdiction('eu');ctx.waitUntil(ns.get(ns.idFromName('basurto-office-v1')).scheduledBackups())},async fetch(request,env){
 if(new URL(request.url).pathname.startsWith('/api/')){
  try{const namespace=env.LOCAL_DEVELOPMENT==='true'?env.OFFICE:env.OFFICE.jurisdiction('eu');const url=new URL(request.url),id=url.searchParams.get('school')||'basurto';const registry=namespace.get(namespace.idFromName('basurto-office-v1'));const config=await registry.school(id,['/api/config','/api/school-enter'].includes(url.pathname));if(!config)return json({error:'Autoescuela no disponible'},404);if(!url.pathname.startsWith('/api/schools')&&!subscriptionActive(config))return json({error:'El uso de esta autoescuela está suspendido. Contacta con AD Mobility.',code:'SUBSCRIPTION_BLOCKED'},423);if(url.pathname.startsWith('/api/schools')&&id!=='basurto')return json({error:'Gestión central no disponible'},403);const office=namespace.get(namespace.idFromName(officeName(id)));await office.configureSchool(config);return office.fetch(request);}catch(e){return json({error:e instanceof Problem?e.message:'No se pudo abrir la autoescuela'},e instanceof Problem?e.status:500)}
 }
 const response=await env.ASSETS.fetch(request),result=new Response(response.body,response);for(const [k,v] of Object.entries(headers))result.headers.set(k,v);if(new URL(request.url).pathname.startsWith('/routes/')){result.headers.set('Content-Security-Policy',"default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob: https://www.geo.euskadi.eus https://www.ign.es https://tile.openstreetmap.org https://www.cartociudad.es; img-src 'self' data: blob: https://www.geo.euskadi.eus https://www.ign.es https://tile.openstreetmap.org; media-src 'self' blob:; frame-src 'self' blob:; worker-src 'self' blob:; font-src 'self'; object-src 'none'; frame-ancestors 'self'; base-uri 'self'; form-action 'none'");result.headers.set('Referrer-Policy','strict-origin-when-cross-origin');result.headers.set('Permissions-Policy','camera=(), microphone=(self), geolocation=()')}if(new URL(request.url).pathname.replace(/\.html$/,'')==='/pdf-viewer')result.headers.set('Content-Security-Policy',headers['Content-Security-Policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'"));return result;
}};
