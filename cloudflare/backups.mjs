import {createCipheriv,createDecipheriv,randomBytes,createHash} from 'node:crypto';
import {Problem} from './store.mjs';
const excluded=new Set(['sessions','request_limits','sqlite_sequence','backup_jobs']);
const quote=n=>'"'+n.replaceAll('"','""')+'"';
export function snapshot(store,school){return store.tx(()=>({format:1,school,created:new Date().toISOString(),tables:store.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' AND name NOT GLOB '__cf_*'").filter(r=>!excluded.has(r.name)).map(r=>({name:r.name,columns:store.all('PRAGMA table_info('+quote(r.name)+')').map(c=>c.name),rows:store.all('SELECT * FROM '+quote(r.name))}))}))}
export function encryptBackup(data,key){if(!/^[a-f0-9]{64}$/.test(key||''))throw Error('Falta configurar la clave privada de copias');const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv),body=Buffer.concat([cipher.update(Buffer.from(JSON.stringify(data),'utf8')),cipher.final()]);return Buffer.concat([iv,cipher.getAuthTag(),body])}
export function decryptBackup(bytes,key){const b=Buffer.from(bytes),decipher=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),b.subarray(0,12));decipher.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([decipher.update(b.subarray(28)),decipher.final()]).toString())}
const preserve=new Set(['users','mfa','access_links','schools','school_grants','admin_setup','login_attempts','operations','audit','operation_restore_conflicts']);
export function validateSnapshot(store,data,school){if(data.format!==1||data.school!==school||!Array.isArray(data.tables))throw new Problem('Copia de otro centro o formato no válido');const current=store.all("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT GLOB '_cf_*' AND name NOT GLOB '__cf_*'").map(r=>r.name);for(const t of data.tables){if(!current.includes(t.name)||excluded.has(t.name))throw new Problem('La estructura de la copia no coincide');const columns=store.all('PRAGMA table_info('+quote(t.name)+')').map(c=>c.name);if(JSON.stringify(columns)!==JSON.stringify(t.columns))throw new Problem('La copia requiere una migración antes de restaurar');}}
export function restoreSnapshot(store,data,school,afterRestore=()=>{}){
 validateSnapshot(store,data,school);
 return store.tx(()=>{
  const restored=data.tables.filter(t=>!preserve.has(t.name));
  const counters=restored.flatMap(t=>t.columns.filter(c=>['version','revision'].includes(c)).map(column=>({table:t.name,column,offset:Number(store.one('SELECT COALESCE(MAX('+quote(column)+'),0) n FROM '+quote(t.name)).n)+1})));
  store.run('PRAGMA defer_foreign_keys=ON');
  const users=data.tables.find(t=>t.name==='users');
  for(const r of users?.rows||[])if(!store.one('SELECT id FROM users WHERE id=?',r.id))store.run('INSERT INTO users(id,name,username,password,role,active) VALUES(?,?,?,?,?,0)',r.id,r.name,r.username,r.password,r.role);
  const confirmed=new Set(data.tables.find(t=>t.name==='operations')?.rows.map(r=>r.id)||[]);
  store.run('CREATE TABLE IF NOT EXISTS operation_restore_conflicts(id TEXT PRIMARY KEY)');
  for(const op of store.all('SELECT id FROM operations'))if(!confirmed.has(op.id))store.run('INSERT OR IGNORE INTO operation_restore_conflicts VALUES(?)',op.id);
  for(const t of restored)store.run('DELETE FROM '+quote(t.name));
  for(const t of restored)for(const r of t.rows)store.run('INSERT INTO '+quote(t.name)+' ('+t.columns.map(quote).join(',')+') VALUES ('+t.columns.map(()=>'?').join(',')+')',...t.columns.map(c=>r[c]));
  for(const c of counters)store.run('UPDATE '+quote(c.table)+' SET '+quote(c.column)+'='+quote(c.column)+'+?',c.offset);
  store.run('DELETE FROM sessions');
  store.run('INSERT INTO audit(actor,action,entity,at) VALUES(?,?,?,?)','platform','backup_restored',school,new Date().toISOString());
  afterRestore();return {ok:true};
 });
}
export function backupFileKeys(data){const keys=new Set();for(const t of data.tables){if(['training_assets','course_package_files'].includes(t.name))for(const r of t.rows)keys.add(r.object_key);if(t.name==='course_packages')for(const r of t.rows)if(r.status==='ready')keys.add('courses/manifests/'+r.id)}return [...keys]}
export async function copyBackupFile(bucket,school,original){
 const source=await bucket.head(original);if(!source)throw new Problem('Falta un archivo compartido. Revisa la biblioteca antes de repetir la copia');
 const saved='backups/files/'+school+'/'+createHash('sha256').update(original+':'+source.etag).digest('hex');let stored=await bucket.head(saved);
 if(!stored){const object=await bucket.get(original,{onlyIf:{etagMatches:source.etag}});if(!object?.body)throw new Problem('Un archivo cambió durante la copia. Vuelve a intentarlo');await bucket.put(saved,object.body,{httpMetadata:object.httpMetadata});stored=await bucket.head(saved)}
 if(!stored)throw new Problem('No se pudo verificar la copia del archivo');return {original,saved,etag:source.etag,savedEtag:stored.etag,size:stored.size};
}
export class Backups{
 constructor(store,env){this.s=store;this.env=env}
 async list(school){let cursor,objects=[];do{const out=await this.env.TRAINING_FILES.list({prefix:'backups/snapshots/'+school+'/',include:['customMetadata'],limit:1000,...(cursor?{cursor}:{})});objects.push(...out.objects);cursor=out.truncated?out.cursor:null;}while(cursor);return objects.map(o=>({key:o.key,created:o.customMetadata?.created,size:o.size})).sort((a,b)=>b.key.localeCompare(a.key))}
}
