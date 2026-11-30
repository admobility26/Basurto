import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {Store,digest} from '../cloudflare/store.mjs';import {SCHEMA} from '../cloudflare/schema.mjs';import {totp,base32} from '../cloudflare/mfa.mjs';import {snapshot,encryptBackup,decryptBackup,restoreSnapshot} from '../cloudflare/backups.mjs';
const pass='Private-testing-password';
function fixture(){const db=new DatabaseSync(':memory:');db.exec('PRAGMA foreign_keys=ON;'+SCHEMA);const s=new Store({all:(q,...p)=>db.prepare(q).all(...p),run:(q,...p)=>db.prepare(q).run(...p),tx:fn=>{db.exec('BEGIN');try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}},{ADMIN_EMAIL:'test@example.test',ADMIN_ACTIVATION_HASH:digest('private'),ADMIN_ACTIVATION_EXPIRES:Date.now()/1000+3600});const session=s.activate({username:'test@example.test',activation:'private',password:pass,confirmation:pass});return {s,user:s.authenticate(session.token),session}}
test('TOTP RFC vector and activation, replay, recovery and login enforcement',()=>{assert.equal(totp(base32(Buffer.from('12345678901234567890')),1),'287082');const {s,user}=fixture();assert.throws(()=>s.mfa.begin(user,'wrong'));const staged=s.mfa.begin(user,pass);assert.equal(s.mfa.status(user.id),false);const otp=totp(staged.secret,Math.floor(Date.now()/30000)),out=s.mfa.enable(user,otp);assert.equal(out.codes.length,10);assert.throws(()=>s.login({username:'test@example.test',password:pass}));assert.throws(()=>s.login({username:'test@example.test',password:pass,otp}));s.login({username:'test@example.test',password:pass,otp:out.codes[0]});assert.throws(()=>s.login({username:'test@example.test',password:pass,otp:out.codes[0]}));assert(!JSON.stringify(s.all('SELECT recovery FROM mfa')).includes(out.codes[1]));s.mfa.disable(user,pass,out.codes[1]);assert.equal(s.mfa.status(user.id),false)});
test('encrypted database restores in isolated database, rejects tampering and wrong center',()=>{const {s}=fixture(),data=snapshot(s,'test'),key='a'.repeat(64),sealed=encryptBackup(data,key);assert(!sealed.toString().includes('test@example.test'));const restored=decryptBackup(sealed,key);s.run("UPDATE users SET name='Changed'");restoreSnapshot(s,restored,'test');assert.equal(s.one('SELECT name FROM users').name,'Changed');assert.equal(s.all('SELECT * FROM sessions').length,0);assert.throws(()=>restoreSnapshot(s,restored,'other'));sealed[30]^=1;assert.throws(()=>decryptBackup(sealed,key))});
import {Backups} from '../cloudflare/backups.mjs';
import {BackupJobs} from '../cloudflare/backup-jobs.mjs';
function objectStore(){
 const objects=new Map();let rejectPut;
 const metadata=(key,o)=>({key,etag:digest(o.body),size:o.body.length,httpMetadata:o.httpMetadata,customMetadata:o.customMetadata});
 const bucket={
  get:async(key,options={})=>{const o=objects.get(key);if(!o)return null;const m=metadata(key,o);if(options.onlyIf?.etagMatches&&options.onlyIf.etagMatches!==m.etag)return m;return {...m,body:o.body,arrayBuffer:async()=>Buffer.from(o.body)}},
  head:async key=>{const o=objects.get(key);return o?metadata(key,o):null},
  put:async(key,body,options={})=>{if(rejectPut?.(key))throw Error('Injected object failure');objects.set(key,{body:Buffer.from(body),...options});return metadata(key,objects.get(key))},
  delete:async key=>objects.delete(key),
  list:async({prefix})=>({objects:[...objects].filter(([key])=>key.startsWith(prefix)).map(([key,o])=>metadata(key,o))})
 };
 return {bucket,objects,fail:fn=>{rejectPut=fn}};
}
async function drain(s,env,until='completed',max=40){
 for(let n=0;n<max;n++){const jobs=new BackupJobs(s,env);if(jobs.latest('test')?.status===until)return jobs.latest('test');await jobs.advance(2)}
 assert.fail('Job did not reach '+until+': '+JSON.stringify(new BackupJobs(s,env).latest('test')));
}
async function fileFixture(count=1){
 const f=fixture(),storage=objectStore();f.s.run('CREATE TABLE training_assets(id TEXT PRIMARY KEY,object_key TEXT)');
 for(let i=0;i<count;i++){f.s.run('INSERT INTO training_assets VALUES(?,?)','a'+i,'formation/assets/'+i);await storage.bucket.put('formation/assets/'+i,'original '+i)}
 f.s.run('INSERT INTO vehicles VALUES(?,?,?,?)','v','Before','TEST','car');
 const env={TRAINING_FILES:storage.bucket,BACKUP_KEY:'b'.repeat(64)};return {...f,...storage,env};
}
test('background copy and restore survive restarts between batches and keep current access controls',async()=>{
 const {s,env,bucket,objects}=await fileFixture(13),jobs=new BackupJobs(s,env);
 const queued=await jobs.begin('test','owner');assert.equal(queued.status,'queued');await jobs.advance(2);assert.equal(jobs.latest('test').stage,'copy');
 s.run("UPDATE vehicles SET name='After snapshot'");
 const copy=await drain(s,env);assert.equal((await new Backups(s,env).list('test')).length,1);
 await bucket.put('formation/assets/0','changed');s.run("UPDATE users SET name='Current owner'");
 await jobs.begin('test','owner',{key:copy.key,confirmation:'test'});assert.equal(jobs.isRestoring(),true);
 const restored=await drain(s,env);assert(restored.safetyKey);assert.equal(s.one('SELECT name FROM vehicles').name,'Before');assert.equal(s.one('SELECT name FROM users').name,'Current owner');assert.equal(objects.get('formation/assets/0').body.toString(),'original 0');assert.equal(s.all('SELECT * FROM sessions').length,0);assert.equal(jobs.isRestoring(),false);assert.equal((await new Backups(s,env).list('test')).length,2);
});
test('failed file recovery pauses the center and resumes from its durable checkpoint',async()=>{
 const {s,env,fail,objects}=await fileFixture(3),jobs=new BackupJobs(s,env);await jobs.begin('test','owner');const copy=await drain(s,env);
 await jobs.begin('test','owner',{key:copy.key,confirmation:'test'});fail(key=>key==='formation/assets/1');
 const paused=await drain(s,env,'paused');assert.equal(paused.stage,'restore-files');assert.equal(jobs.isRestoring(),true);assert.equal(jobs.hasWork(),false);assert.equal(paused.done,1);
 fail(null);jobs.retry('test',paused.id);await drain(s,env);assert.equal(jobs.isRestoring(),false);assert.equal(objects.get('formation/assets/1').body.toString(),'original 1');
});
test('missing backup objects fail verification before restoring data and leave original center available',async()=>{
 const {s,env,objects}=await fileFixture(),jobs=new BackupJobs(s,env);await jobs.begin('test','owner');const copy=await drain(s,env);
 const data=decryptBackup(objects.get(copy.key).body,env.BACKUP_KEY);data.files[0].saved+='missing';objects.get(copy.key).body=encryptBackup(data,env.BACKUP_KEY);
 s.run("UPDATE vehicles SET name='Current'");await jobs.begin('test','owner',{key:copy.key,confirmation:'test'});await drain(s,env,'failed');assert.equal(jobs.isRestoring(),false);assert.equal(s.one('SELECT name FROM vehicles').name,'Current');
});
test('database rollback never advances the restore checkpoint to publishing',async()=>{
 const {s,env,objects}=await fileFixture(),jobs=new BackupJobs(s,env);await jobs.begin('test','owner');const copy=await drain(s,env);
 const target=decryptBackup(objects.get(copy.key).body,env.BACKUP_KEY),students=target.tables.find(t=>t.name==='students');students.rows.push({id:'orphan',name:'Invalid fixture',permit:'B',teacher_id:'missing',reference:''});objects.get(copy.key).body=encryptBackup(target,env.BACKUP_KEY);
 s.run("UPDATE vehicles SET name='Current'");await jobs.begin('test','owner',{key:copy.key,confirmation:'test'});const paused=await drain(s,env,'paused');assert.equal(paused.stage,'database');assert.equal(s.one('SELECT name FROM vehicles').name,'Current');assert.equal(s.all('SELECT * FROM students').length,0);
 // Repair the deliberately corrupted test snapshot and retry the same job.
 students.rows=[];objects.get(copy.key).body=encryptBackup(target,env.BACKUP_KEY);jobs.retry('test',paused.id);await drain(s,env);assert.equal(s.one('SELECT name FROM vehicles').name,'Before');
});
test('restore invalidates discarded operation receipts and advances every optimistic version',()=>{
 const {s,user}=fixture();s.run('INSERT INTO vehicles VALUES(?,?,?,?)','v','Test','TEST','car');s.run('INSERT INTO students VALUES(?,?,?,?,?)','s','Student','B',user.id,'');s.run('INSERT INTO lessons VALUES(?,?,?,?,?,?,?,?,?,?)','l','s',user.id,'v',null,'2026-11-01T09:00:00.000Z','2026-11-01T10:00:00.000Z','Pistas','planned',8);s.run('INSERT INTO vehicle_blocks VALUES(?,?,?,?,?,?,?,?)','block','v','2026-12-01T09:00:00.000Z',null,'maintenance','',3,1);
 const before={action:'vehicle',operation_id:'confirmed-before',name:'Before',plate:'BEFORE',kind:'car'};s.mutate(user,before);const saved=snapshot(s,'test');
 const after={action:'vehicle',operation_id:'confirmed-after',name:'After',plate:'AFTER',kind:'car'};s.mutate(user,after);s.run('UPDATE lessons SET version=15');s.run('UPDATE vehicle_blocks SET version=12');
 restoreSnapshot(s,saved,'test');assert.equal(s.one('SELECT version FROM lessons').version,24);assert.equal(s.one('SELECT version FROM vehicle_blocks').version,16);assert.throws(()=>s.mutate(user,after),e=>e.status===409&&e.message.includes('restaurado'));assert(s.mutate(user,before).ok);assert.equal(s.all("SELECT * FROM vehicles WHERE plate='AFTER'").length,0);
});

test('snapshot excludes Cloudflare alarm metadata and durable job internals',()=>{const {s}=fixture();s.run('CREATE TABLE _cf_METADATA(key TEXT PRIMARY KEY,value TEXT)');s.run('INSERT INTO _cf_METADATA VALUES(?,?)','alarm','internal');new BackupJobs(s,{});const data=snapshot(s,'test');assert(!data.tables.some(t=>t.name.startsWith('_cf_')||t.name==='backup_jobs'));});
