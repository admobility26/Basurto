import {randomUUID} from 'node:crypto';
import {Problem} from './store.mjs';
import {snapshot,validateSnapshot,restoreSnapshot,encryptBackup,decryptBackup,backupFileKeys,copyBackupFile} from './backups.mjs';

const active = ['queued','running','paused'];
const stamp = () => new Date().toISOString();
// Progress survives Worker restarts. File work is split across alarms, never a long
// blockConcurrencyWhile section. Snapshots and intermediate data stay encrypted.
export class BackupJobs {
 constructor(store,env){
  this.s=store;this.env=env;this.bucket=env.TRAINING_FILES;
  store.run('CREATE TABLE IF NOT EXISTS backup_jobs(id TEXT PRIMARY KEY,school TEXT NOT NULL,kind TEXT NOT NULL,status TEXT NOT NULL,payload TEXT NOT NULL)');
 }
 current(){const r=this.s.one("SELECT payload FROM backup_jobs WHERE status IN ('queued','running','paused') ORDER BY rowid DESC LIMIT 1");return r?JSON.parse(r.payload):null}
 latest(school){const r=this.s.one('SELECT payload FROM backup_jobs WHERE school=? ORDER BY rowid DESC LIMIT 1',school);return r?this.public(JSON.parse(r.payload)):null}
 public(j){return {id:j.id,kind:j.kind,status:j.status,stage:j.stage,done:j.index||0,total:j.total||0,error:j.error||'',created:j.created,completed:j.completed,key:j.output,safetyKey:j.safetyKey}}
 save(j){this.s.run('INSERT OR REPLACE INTO backup_jobs VALUES(?,?,?,?,?)',j.id,j.school,j.kind,j.status,JSON.stringify(j))}
 isRestoring(){const j=this.current();return !!j&&j.kind==='restore'}
 hasWork(){const j=this.current();return !!j&&j.status!=='paused'}
 async write(key,data){await this.bucket.put(key,encryptBackup(data,this.env.BACKUP_KEY))}
 async read(key){const obj=await this.bucket.get(key);if(!obj)throw new Problem('No se encuentra un archivo de la copia');return decryptBackup(await obj.arrayBuffer(),this.env.BACKUP_KEY)}
 async begin(school,actor,restore){
  const existing=this.current();if(existing){if(!restore&&existing.kind==='create')return this.public(existing);throw new Problem('Este centro ya tiene una copia o restauración en curso',409)}
  if(!/^[a-f0-9]{64}$/.test(this.env.BACKUP_KEY||''))throw new Problem('La clave privada de copias no está configurada',503);
  const id=randomUUID(),created=stamp(),j={id,school,actor,created,kind:restore?'restore':'create',status:'queued',stage:'capture',index:0,total:0,attempts:0,work:'backups/work/'+school+'/'+id+'.enc',output:'backups/snapshots/'+school+'/'+created.replaceAll(':','-')+'-'+id+'.enc'};
  if(restore){if(restore.confirmation!==school||typeof restore.key!=='string'||!restore.key.startsWith('backups/snapshots/'+school+'/'))throw new Problem('Confirma el identificador del centro');j.target=restore.key;}
  this.save(j);return this.public(j);
 }
 retry(school,id){const j=this.current();if(!j||j.id!==id||j.school!==school||j.status!=='paused')throw new Problem('No hay una restauración pausada para reintentar',409);j.status='queued';j.attempts=0;j.error='';this.save(j);return this.public(j)}
 async advance(limit=10){
  const j=this.current();if(!j||j.status==='paused')return;
  j.status='running';this.save(j);
  try{
   if(j.stage==='capture'){
    if(j.kind==='restore')validateSnapshot(this.s,await this.read(j.target),j.school);
    const data=snapshot(this.s,j.school);data.files=[];data.plan=backupFileKeys(data);j.total=data.plan.length;
    await this.write(j.work,data);j.stage='copy';j.index=0;
   }else if(j.stage==='copy'){
    const data=await this.read(j.work);j.index=data.files.length;
    for(let n=0;n<limit&&j.index<data.plan.length;n++,j.index++)data.files.push(await copyBackupFile(this.bucket,j.school,data.plan[j.index]));
    await this.write(j.work,data);
    if(j.index===data.plan.length){
     delete data.plan;
     await this.bucket.put(j.output,encryptBackup(data,this.env.BACKUP_KEY),{customMetadata:{school:j.school,created:data.created,files:String(data.files.length)}});
     this.s.run('INSERT INTO audit(actor,action,entity,at) VALUES(?,?,?,?)',j.actor,'backup_created',j.school,stamp());
     if(j.kind==='create'){j.status='completed';j.completed=stamp()}
     else{j.safetyKey=j.output;j.stage='verify';j.index=0;}
    }
   }else if(j.stage==='verify'){
    const target=await this.read(j.target);validateSnapshot(this.s,target,j.school);this.validateFiles(target,j.school);
    j.total=target.files.length;
    for(let n=0;n<limit&&j.index<target.files.length;n++,j.index++)await this.checkFile(target.files[j.index]);
    if(j.index===target.files.length){j.stage='restore-files';j.index=0;}
   }else if(j.stage==='restore-files'){
    const target=await this.read(j.target),files=target.files.filter(f=>!f.original.startsWith('courses/manifests/'));j.total=files.length;
    for(let n=0;n<limit&&j.index<files.length;n++,j.index++)await this.restoreFile(files[j.index]);
    if(j.index===files.length){j.stage='database';j.index=0;}
   }else if(j.stage==='database'){
    const target=await this.read(j.target);
    // Commit the data and next stage together so a restarted alarm never restores
    // the database twice or accepts writes between the restore and its checkpoint.
    const checkpoint={...j,stage:'publish',index:0};
    restoreSnapshot(this.s,target,j.school,()=>this.save(checkpoint));
    Object.assign(j,checkpoint);
   }else if(j.stage==='publish'){
    const target=await this.read(j.target),files=target.files.filter(f=>f.original.startsWith('courses/manifests/'));j.total=files.length;
    for(let n=0;n<limit&&j.index<files.length;n++,j.index++)await this.restoreFile(files[j.index]);
    if(j.index===files.length){
     const before=await this.read(j.safetyKey),keep=new Set(files.map(f=>f.original));
     for(const f of before.files.filter(f=>f.original.startsWith('courses/manifests/')&&!keep.has(f.original)))await this.bucket.delete(f.original);
     j.status='completed';j.completed=stamp();
    }
   }
   j.attempts=0;j.error='';this.save(j);
   if(j.status==='completed')try{await this.bucket.delete(j.work)}catch{/* A private intermediate copy may be cleaned up later. */}
  }catch(error){
   j.attempts=(j.attempts||0)+1;
   j.error=error instanceof Problem?error.message:'No se pudo completar el paso. La copia anterior se conserva.';
   // Once file restoration has started, keep the center closed on a persistent
   // error. Maintenance can retry; do not reopen it in a partially restored state.
   const changed=j.kind==='restore'&&['restore-files','database','publish'].includes(j.stage);
   j.status=j.attempts>=5?(changed?'paused':'failed'):'queued';this.save(j);
   if(j.status==='failed'||j.status==='paused')this.s.run('INSERT INTO audit(actor,action,entity,at) VALUES(?,?,?,?)',j.actor,'backup_job_'+j.status,j.school,stamp());
  }
 }
 validateFiles(data,school){
  const expected=new Set(backupFileKeys(data));
  if(!Array.isArray(data.files)||data.files.length!==expected.size)throw new Problem('La copia no contiene todos los archivos del centro');
  for(const file of data.files){if(!expected.delete(file.original)||typeof file.saved!=='string'||!file.saved.startsWith('backups/files/'+school+'/'))throw new Problem('Archivo de copia no válido');}
 }
 async checkFile(file){const head=await this.bucket.head(file.saved);if(!head||(file.savedEtag&&head.etag!==file.savedEtag)||(Number.isFinite(file.size)&&head.size!==file.size))throw new Problem('Falta un archivo de la copia o no coincide con el original');}
 async restoreFile(file){await this.checkFile(file);const saved=await this.bucket.get(file.saved);if(!saved?.body)throw new Problem('Archivo de copia no disponible');await this.bucket.put(file.original,saved.body,{httpMetadata:saved.httpMetadata});}
}
