try{
 const params=new URLSearchParams(location.search);let school=params.get('school');
 if(!school){try{school=JSON.parse(sessionStorage.getItem('school-selected')||'null')?.id}catch{}}
 school||='basurto';
 if(!/^[a-z0-9][a-z0-9-]{1,47}$/.test(school))throw Error('Selecciona tu autoescuela y abre el curso desde su biblioteca.');
 const suffix='?school='+encodeURIComponent(school);
 const boot=await fetch('/api/bootstrap'+suffix).then(r=>{if(!r.ok)throw Error('Inicia sesión en tu autoescuela para abrir el curso.');return r.json()});
 if(boot.schoolId&&boot.schoolId!==school)throw Error('El curso debe abrirse desde la biblioteca de tu autoescuela.');
 const r=await fetch('/api/training/action'+suffix,{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-Token':boot.csrf},body:JSON.stringify({action:'package_open',id:params.get('id'),operation_id:crypto.randomUUID()})}),out=await r.json();
 if(!r.ok)throw Error(out.error);
 const target=new URL(out.url);
 if(target.origin!=='https://basurto-cursos.admobility26.workers.dev'&&!(location.hostname==='127.0.0.1'&&target.origin==='http://127.0.0.1:8790'))throw Error('Destino no permitido');
 location.replace(target.href);
}catch(e){document.querySelector('h1').textContent='No se pudo abrir el curso';document.querySelector('#message').textContent=e.message}
