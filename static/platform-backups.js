'use strict';
window.PlatformBackups={async open(box,school,api){
 const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const date=v=>v?new Date(v).toLocaleString('es-ES'):'Fecha no disponible';
 const instance={};box.backupPanel=instance;let timer,lastJob;
 const alive=()=>box.isConnected&&box.backupPanel===instance;
 const stop=()=>clearTimeout(timer);
 function failure(error){if(!alive())return;stop();box.innerHTML='<p role="alert"></p><button id="refreshBackups">Volver a comprobar</button>';box.querySelector('[role=alert]').textContent=error.status===401&&lastJob?.kind==='restore'?'La restauración ha cerrado la sesión. Continúa en segundo plano; vuelve a entrar en mantenimiento para comprobar el resultado.':error.message;box.querySelector('button').onclick=()=>draw().catch(failure);}
 function progress(job){
  if(!job)return '';
  if(job.status==='completed')return job.kind==='restore'?'Restauración completada. Los usuarios del centro deben volver a identificarse.':'Copia completada: '+date(job.completed);
  if(job.status==='failed')return 'La operación no se completó. '+job.error+' Puedes volver a iniciarla.';
  if(job.status==='paused')return 'Restauración pausada: '+job.error+' El centro permanece cerrado para evitar cambios sobre datos incompletos.';
  const stages={capture:'Preparando los datos',copy:job.kind==='restore'?'Guardando una copia antes de restaurar':'Copiando archivos',verify:'Comprobando la copia','restore-files':'Recuperando archivos',database:'Restaurando los datos',publish:'Publicando los cursos'};
  return (stages[job.stage]||'En espera')+(job.total?' · '+job.done+' de '+job.total+' archivos':'')+'. Puedes cerrar este panel; el servidor continuará.'+(job.error?' Reintentando: '+job.error:'');
 }
 async function draw(){
  stop();const out=await api('schools/backups',{id:school.id,action:'list'});if(!alive())return;
  lastJob=out.job;const active=lastJob&&['queued','running','paused'].includes(lastJob.status);
  box.innerHTML=`<h3>Copias de seguridad</h3><p>Datos de gestión cifrados y archivos de cursos del centro. Los vídeos y materiales guardados solo en dispositivos no están incluidos. Copia automática diaria a las 03:00 UTC.</p><p role="status">${escape(progress(lastJob))}</p>${lastJob?.status==='paused'?'<button id="retryBackup">Reintentar restauración</button>':''}<button id="createBackup" ${active?'disabled':''}>Crear copia ahora</button><button id="closeBackups">Cerrar panel</button><div>${out.copies.map((c,i)=>`<p>${escape(date(c.created))} · ${(c.size/1024).toFixed(1)} KB de datos <button data-restore="${i}" ${active?'disabled':''}>Restaurar esta copia</button></p>`).join('')||'<p>No hay copias completadas todavía.</p>'}</div>`;
  box.querySelector('#closeBackups').onclick=()=>{stop();box.backupPanel=null;box.replaceChildren()};
  box.querySelector('#createBackup').onclick=async e=>{e.target.disabled=true;try{lastJob=(await api('schools/backups',{id:school.id,action:'create'})).job;await draw()}catch(error){failure(error)}};
  const retry=box.querySelector('#retryBackup');if(retry)retry.onclick=async()=>{retry.disabled=true;try{await api('schools/backups',{id:school.id,action:'retry',job:lastJob.id});await draw()}catch(error){failure(error)}};
  box.querySelectorAll('[data-restore]').forEach(b=>b.onclick=()=>restoreForm(out.copies[Number(b.dataset.restore)]));
  if(active&&lastJob.status!=='paused')timer=setTimeout(()=>{if(alive())draw().catch(failure)},2500);
 }
 function restoreForm(copy){
  stop();box.innerHTML=`<h3>Restaurar ${escape(school.name)}</h3><p>Se sustituirán los datos de gestión por los de ${escape(date(copy.created))}. El centro quedará temporalmente cerrado y sus usuarios tendrán que identificarse de nuevo. Se conservan accesos, permisos y suscripciones actuales. Antes se crea una copia del estado actual. Los cambios pendientes anteriores deberán revisarse.</p><form><label>Escribe ${escape(school.id)} para confirmar<input name="confirmation" required autocomplete="off"></label><label>Tu contraseña de mantenimiento<input name="password" type="password" required autocomplete="current-password"></label><label>Código del autenticador o recuperación (si está activo)<input name="otp" autocomplete="one-time-code"></label><button>Iniciar restauración</button><p role="alert"></p></form><button id="cancelRestore">Cancelar</button>`;
  box.querySelector('#cancelRestore').onclick=()=>draw().catch(failure);
  box.querySelector('form').onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button');b.disabled=true;try{lastJob=(await api('schools/backups',{action:'restore',id:school.id,key:copy.key,...Object.fromEntries(new FormData(f))})).job;f.reset();await draw()}catch(error){if(f.isConnected){f.querySelector('[role=alert]').textContent=error.message;b.disabled=false}else failure(error)}};
 }
 try{await draw()}catch(error){failure(error)}
}};
