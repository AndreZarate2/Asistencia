'use strict';
const $=id=>document.getElementById(id);
function icon(name){return '<svg aria-hidden="true" viewBox="0 0 24 24"><use href="/assets/icons.svg#'+name+'"></use></svg>'}
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
function message(id,text=''){const el=$(id);el.textContent=text;el.hidden=!text}
function wait(btn,label){
 const old=btn.innerHTML;btn.disabled=true;btn.setAttribute('aria-busy','true');
 btn.innerHTML=icon('LoaderCircle');btn.append(document.createTextNode(label));
 return ()=>{btn.disabled=false;btn.removeAttribute('aria-busy');btn.innerHTML=old}
}
async function api(action,body,params={}){
 const url='/api/attendance?'+new URLSearchParams({action,...params});
 const r=await fetch(url,body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 let result;try{result=await r.json()}catch{throw Error('No se pudo contactar al servidor. Intenta nuevamente.')}
 if(!r.ok){const e=Error(result.error||'No fue posible completar la operación.');e.status=r.status;throw e}
 return result;
}
const fmtDate=iso=>iso.split('-').reverse().join('/');
const fmtTime=value=>{const [h,m]=value.split(':');return (Number(h)%12||12)+':'+m+(+h>=12?' p. m.':' a. m.')};
const tz='America/Lima';
let dniAccess=false,partial=false,legacy=false;
function showAccess(){
 const useDni=dniAccess&&!legacy;
 $('staff').hidden=$('pin').disabled=!staffMode||useDni;
 $('dniCaption').textContent=staffMode&&useDni?'DNI de Staff':'DNI';
 $('staffHint').textContent=useDni?'Tu DNI es tu PIN. Confirma tu nombre antes de firmar.':'Ingresa tu PIN personal y tu DNI para continuar.';
 $('usePin').hidden=!staffMode||!partial;
 $('usePin').textContent=legacy?'Usar mi DNI vinculado':'Mi DNI aún no está vinculado · Usar PIN';
}
$('usePin').onclick=()=>{if(busy)return;legacy=!legacy;$('pin').value='';message('formError');showAccess();$(legacy?'pin':'dni').focus()};
function setMode(cfg){
 dniAccess=!!cfg.dniAccess;partial=!!cfg.partial;legacy=false;
 $('trialFlag').hidden=!cfg.trial;
 $('modeLabel').textContent=(cfg.trial?'Pruebas 24 h':'Horario normal')+' · '+(partial?'1 DNI vinculado':dniAccess?'2 DNI vinculados':'PIN de Staff actual');
 showAccess();
}
let offset=0,ready=false,day='',staffMode=false,proof=null,busy=false,session=null;
const now=()=>new Date(Date.now()+offset);
const dateIso=d=>new Intl.DateTimeFormat('sv-SE',{timeZone:tz}).format(d);
const hhmm=d=>new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d);
const localDay=()=>dateIso(now());
function paintClock(){
 const t=now(),[h,m]=hhmm(t).split(':');
 $('time').textContent=String(+h%12||12).padStart(2,'0')+':'+m+':'+String(t.getUTCSeconds()).padStart(2,'0');
 $('meridiem').textContent=+h<12?'a. m.':'p. m.';
 if(day!==dateIso(t)){
  day=dateIso(t);$('dateLabel').dateTime=day;
  const label=new Intl.DateTimeFormat('es-PE',{timeZone:tz,weekday:'long',day:'numeric',month:innerWidth<=510?'short':'long',year:'numeric'}).format(t);
  $('dateLabel').textContent=label.charAt(0).toUpperCase()+label.slice(1);
  $('date').max=day;
 }
 if(proof&&proof.until<=Date.now()&&!busy)resetGPS();
}
async function syncTime(){
 try{
  const s=await api('status');
  offset=Date.parse(s.date+'T'+s.seconds+'-05:00')-Date.now();
  $('project').textContent=s.project;document.title=s.project+' · Asistencia';
  ready=s.ready;if(ready)setMode(s);paintClock();message('service',ready?'':'El registro aún no está disponible. Contacta al responsable de obra.');
 }catch{ready=false;message('service','No hay conexión con el servidor. Revisa tu conexión y vuelve a cargar la página.')}
 if(!busy)$('next').disabled=!ready;
}
window.addEventListener('resize',()=>{day='';paintClock()});paintClock();setInterval(paintClock,1000);syncTime();window.addEventListener('online',syncTime);
document.querySelectorAll('[data-toggle]').forEach(btn=>btn.onclick=()=>{
 const input=$(btn.dataset.toggle),show=input.type==='password';input.type=show?'text':'password';
 btn.innerHTML=icon(show?'EyeOff':'Eye');btn.setAttribute('aria-label',(show?'Ocultar':'Mostrar')+(input.id==='pin'?' PIN':' contraseña'));
});
function stateGPS(style,title,detail,btn){
 $('geoBox').className='checkrow '+style;$('geoTitle').textContent=title;$('geoText').textContent=detail;
 $('locate').innerHTML=icon(style==='ok'?'Check':'LocateFixed')+btn;
}
function resetGPS(){proof=null;stateGPS('','Ubicación de obra','Radio permitido de 20 m','Verificar')}
function roleChanged(){
 staffMode=$('details').elements.role.value==='staff';
 $('worker').hidden=$('name').disabled=$('geoBox').hidden=$('limit').hidden=staffMode;
 $('manual').hidden=$('arrival').disabled=$('staffNote').hidden=!staffMode;
 legacy=false;showAccess();
 $('pin').value='';$('pin').type='password';$('dni').value='';$('name').value='';$('arrival').value=staffMode?hhmm(now()):'';
 document.querySelector('[data-toggle=pin]').innerHTML=icon('Eye');
 proof=null;session=null;resetGPS();clearSign();message('formError');
}
document.querySelectorAll('input[name=role]').forEach(r=>r.onchange=roleChanged);
$('dni').oninput=()=>{$('dni').value=$('dni').value.replace(/\D/g,'').slice(0,8)};
function getGPS(){
 if(staffMode)throw Error('Selecciona el perfil de operario.');
 return new Promise((resolve,reject)=>{
  if(!navigator.geolocation)return reject(Error('Tu navegador no permite utilizar GPS.'));
  navigator.geolocation.getCurrentPosition(({coords:c})=>resolve({lat:c.latitude,lon:c.longitude,accuracy:c.accuracy}),
  e=>reject(Error(e.code===1?'Permite el acceso a la ubicación precisa en el navegador.':e.code===3?'Se agotó el tiempo. Intenta de nuevo en un espacio abierto.':'Activa el GPS del teléfono y vuelve a intentarlo.')),
  {enableHighAccuracy:true,maximumAge:0,timeout:20000});
 });
}
function lock(value){
 busy=value;
 for(const el of document.querySelectorAll('[name=role],#next,#locate,#openAdmin,#edit,#send'))el.disabled=value;
 $('next').disabled=value||!ready;
}
async function checkGPS(){
 proof=null;stateGPS('','Verificando ubicación…','Permite el acceso al GPS.','Esperar');
 try{
  const geo=await getGPS(),s=await api('check',{geo});
  proof={...s,until:Date.now()+590000};
  stateGPS('ok','Ubicación verificada',s.distance+' m de la obra · '+fmtTime(s.time),'Repetir');
 }catch(e){stateGPS('bad','Sin verificar',e.message,'Reintentar');throw e}
}
$('locate').onclick=async()=>{if(busy||staffMode)return;lock(true);message('formError');try{await checkGPS()}catch{}finally{lock(false)}};
function step(second){
 $('details').hidden=second;$('sign').hidden=!second;
 $('step1').classList.toggle('complete',second);$('step1').querySelector('b').innerHTML=second?icon('Check'):'1';
 $(second?'step1':'step2').removeAttribute('aria-current');$(second?'step2':'step1').setAttribute('aria-current','step');
 if(innerWidth<801)window.scrollTo({top:0,behavior:'smooth'});
}
$('details').onsubmit=async e=>{
 e.preventDefault();if(!ready||busy)return;
 message('formError');lock(true);const restore=wait($('next'),staffMode?'Validando PIN…':proof?'Preparando firma…':'Verificando ubicación…');
 try{
  const dni=$('dni').value;
  if(staffMode){
   const arrival=$('arrival').value;
   const useDni=dniAccess&&!legacy;
   const pin=useDni?dni:$('pin').value.replace(/[\s\u200B]/g,'');
   if(!/^\d{8}$/.test(pin))throw Error('Escribe los 8 dígitos de tu PIN personal de Staff.');
   const s=await api('staff',{pin,dni,useDni});
   if(arrival>s.time)throw Error('La hora de entrada no puede ser posterior a la hora actual.');
   session={role:'staff',name:s.name,dni,arrival,proof:s.proof,date:s.date};
   $('pin').value='';
  }else{
   const name=$('name').value.trim().replace(/\s+/g,' ');
   if(name.length<5||!name.includes(' ')||!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(name))throw Error('Escribe tus apellidos y nombres completos.');
   if(!proof||proof.until<=Date.now()||proof.date!==localDay())await checkGPS();
   session={role:'operario',name,dni,arrival:proof.time,date:proof.date,proof:proof.proof};
  }
  if($('dni').value!==dni||(!staffMode&&$('name').value.trim().replace(/\s+/g,' ')!==session.name)||(staffMode&&$('arrival').value!==session.arrival)){throw Error('Los datos cambiaron. Revisa los campos y vuelve a continuar.')}
  $('who').textContent=session.name;$('when').textContent=fmtDate(session.date)+' · Entrada '+fmtTime(session.arrival)+' · DNI '+session.dni;
  $('terms').textContent='Confirmo mis datos y autorizo el uso de mi firma'+(staffMode?'':' y la verificación puntual de mi ubicación')+' para registrar mi asistencia.';
  message('signError');step(true);
 }catch(e){if(staffMode||$('geoText').textContent!==e.message)message('formError',e.message)}
 finally{restore();lock(false)}
};
$('edit').onclick=()=>{session=null;$('consent').checked=false;step(false)};
const pad=$('signature'),ctx=pad.getContext('2d');let drawn=false,drawing=false,upload=null,fileMode=false,loadId=0;
ctx.strokeStyle='#17222c';ctx.lineWidth=4.4;ctx.lineCap=ctx.lineJoin='round';
function point(e){let r=pad.getBoundingClientRect();return [(e.clientX-r.left)*pad.width/r.width,(e.clientY-r.top)*pad.height/r.height]}
pad.onpointerdown=e=>{if(!e.isPrimary||busy)return;e.preventDefault();pad.setPointerCapture(e.pointerId);drawing=true;ctx.beginPath();ctx.moveTo(...point(e));$('hint').hidden=true};
pad.onpointermove=e=>{if(!drawing||!e.isPrimary)return;ctx.lineTo(...point(e));ctx.stroke();drawn=true};
pad.onpointerup=pad.onlostpointercapture=pad.onpointercancel=()=>{drawing=false;$('hint').hidden=drawn};
$('clear').onclick=()=>{ctx.clearRect(0,0,pad.width,pad.height);drawn=false;$('hint').hidden=false};
function tab(file){fileMode=file;$('drawTab').setAttribute('aria-pressed',!file);$('fileTab').setAttribute('aria-pressed',file);$('drawArea').hidden=file;$('fileArea').hidden=!file;message('signError')}
$('drawTab').onclick=()=>tab(false);$('fileTab').onclick=()=>tab(true);
function clearSign(){++loadId;$('clear').click();$('file').value='';$('preview').removeAttribute('src');$('preview').hidden=true;$('fileHint').hidden=false;upload=null;$('consent').checked=false;tab(false)}
function signatureJPEG(img){
 const c=document.createElement('canvas');c.width=720;c.height=240;const x=c.getContext('2d');
 const ratio=Math.min(c.width/img.width,c.height/img.height),w=img.width*ratio,h=img.height*ratio;
 x.fillStyle='#fff';x.fillRect(0,0,720,240);x.drawImage(img,(720-w)/2,(240-h)/2,w,h);
 return c.toDataURL('image/jpeg',.83);
}
$('file').onchange=async()=>{
 const file=$('file').files[0],id=++loadId;upload=null;$('preview').hidden=true;$('fileHint').hidden=false;message('signError');
 if(!file)return;
 if(file.size>8388608||!['image/jpeg','image/png','image/webp'].includes(file.type))return message('signError','Usa una imagen JPG, PNG o WebP de hasta 8 MB.');
 const url=URL.createObjectURL(file);
 try{const img=new Image();img.src=url;await img.decode();if(id!==loadId)return;upload=signatureJPEG(img);$('preview').src=upload;$('preview').hidden=false;$('fileHint').hidden=true}
 catch{message('signError','No se pudo abrir la imagen. Selecciona otra.')}finally{URL.revokeObjectURL(url)}
};
$('sign').onsubmit=async e=>{
 e.preventDefault();if(busy||!session)return;
 message('signError');const signature=fileMode?upload:drawn?signatureJPEG(pad):null;
 if(!signature)return message('signError','Dibuja tu firma o selecciona una imagen.');
 const payload={...session,signature,consent:$('consent').checked};
 lock(true);const restore=wait($('send'),'Registrando…');
 try{
  if(payload.role==='operario'){
   if(!proof||Date.now()>=proof.until)throw Error('La ubicación venció. Pulsa Editar y verifica de nuevo.');
   payload.geo=await getGPS();
  }
  const data=await api('register',payload);
  $('doneName').textContent=data.name;$('receipt').replaceChildren();
  for(const [label,val] of [['Fecha',fmtDate(data.date)],['Entrada',fmtTime(data.arrival)],['Salida prevista',fmtTime(data.departure)],['Estado',data.status+(data.trial?' · Prueba':'')]]){
   const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=val;row.append(dt,dd);$('receipt').append(row)
  }
  $('progress').hidden=$('sign').hidden=true;$('done').hidden=false;session=null;proof=null;$('details').reset();clearSign();$('who').textContent=$('when').textContent='';window.scrollTo(0,0);
 }catch(e){message('signError',e.message+(e.status===403?' Pulsa Editar para volver a identificarte.':''))}
 finally{restore();lock(false)}
};
$('reset').onclick=()=>{roleChanged();step(false);$('done').hidden=true;$('progress').hidden=false;$('receipt').replaceChildren();$('doneName').textContent='';syncTime()};
