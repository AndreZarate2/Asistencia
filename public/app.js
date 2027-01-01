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
let person=null,pending=false,sequence=0,debounce;
function setMode(cfg){
 $('trialFlag').hidden=!cfg.trial;
 $('modeLabel').textContent=(cfg.trial?'Pruebas 24 h':'Horario normal')+' · '+(cfg.partial?'1 DNI vinculado':cfg.dniAccess?'2 DNI vinculados':'Staff pendiente');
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
 if(person&&staffMode&&!$('manual').hidden)$('arrival').max=hhmm(t);
 if(proof&&proof.until<=Date.now()&&!busy)resetGPS();
}
async function syncTime(){
 try{
  const s=await api('status');
  offset=Date.parse(s.date+'T'+s.seconds+'-05:00')-Date.now();
  $('project').textContent=s.project;document.title=s.project+' · Asistencia';
  ready=s.ready;if(ready)setMode(s);paintClock();message('service',ready?'':'El registro aún no está disponible. Contacta al responsable de obra.');
 }catch{ready=false;message('service','No hay conexión con el servidor. Revisa tu conexión y vuelve a cargar la página.')}
 if(!busy)showNext();
}
window.addEventListener('resize',()=>{day='';paintClock()});paintClock();setInterval(paintClock,1000);syncTime();window.addEventListener('online',syncTime);
document.querySelectorAll('[data-toggle]').forEach(btn=>btn.onclick=()=>{
 const input=$(btn.dataset.toggle),show=input.type==='password';input.type=show?'text':'password';
 btn.innerHTML=icon(show?'EyeOff':'Eye');btn.setAttribute('aria-label',(show?'Ocultar':'Mostrar')+' contraseña');
});
function stateGPS(style,title,detail,btn){
 $('geoBox').className='checkrow '+style;$('geoTitle').textContent=title;$('geoText').textContent=detail;
 $('locate').innerHTML=icon(style==='ok'?'Check':'LocateFixed')+btn;
}
function resetGPS(){proof=null;stateGPS('','Ubicación de obra','Radio permitido de 20 m','Activar ubicación')}
function showNext(){
 const n=$('next');
 n.disabled=!ready||busy||pending||$('dni').value.length!==8;
 if(busy)return;
 const label=!person?(pending?'Consultando DNI…':'Verificar DNI'):person.saved?(staffMode?'Registrar asistencia':'Verificar GPS y registrar'):'Continuar a la firma';
 n.innerHTML=label+icon(person?.saved?'Check':'ArrowRight');
}
function resetPerson(){
 ++sequence;clearTimeout(debounce);pending=false;person=null;proof=null;session=null;staffMode=false;
 $('dni').readOnly=false;$('changeDni').hidden=$('identity').hidden=$('geoBox').hidden=$('reuseNote').hidden=true;
 $('arrival').disabled=$('manual').hidden=$('worker').hidden=$('name').disabled=true;
 $('name').value=$('arrival').value='';$('limit').hidden=false;$('firstHint').hidden=false;
 $('digitCount').textContent=$('dni').value.length+' / 8';
 $('intro').textContent='Ingresa tu DNI para identificarte.';
 message('formError');message('dniStatus');resetGPS();showNext();
}
function newEntry(){
 $('details').reset();clearSign();resetPerson();step(false);
 $('who').textContent=$('when').textContent='';$('progress').hidden=false;$('done').hidden=true;$('receipt').replaceChildren();$('doneName').textContent='';
}
$('changeDni').onclick=()=>{if(!busy){newEntry();$('dni').focus()}};
$('dni').oninput=()=>{
 $('dni').value=$('dni').value.replace(/\D/g,'').slice(0,8);
 resetPerson();
 if($('dni').value.length===8)debounce=setTimeout(lookup,250);
};
async function lookup(){
 clearTimeout(debounce);
 const dni=$('dni').value;
 if(!/^\d{8}$/.test(dni)||busy||pending||person)return;
 const current=++sequence;
 pending=true;showNext();message('formError');message('dniStatus','Buscando tu perfil…');
 try{
  const result=await api('identify',{dni});
  if(sequence!==current||$('dni').value!==dni)return;
  person={...result,dni};staffMode=result.role==='staff';
  $('dni').readOnly=true;$('changeDni').hidden=false;$('firstHint').hidden=true;
  $('identity').hidden=false;
  $('roleLabel').textContent=staffMode?'Staff':'Operario';
  $('personLabel').textContent=result.label||'Primer ingreso';
  $('profileState').textContent=result.saved?'Firma guardada':result.hasName?'Falta registrar tu firma':'Completa tus datos una sola vez';
  $('intro').textContent='Comprueba tus datos antes de continuar.';
  $('manual').hidden=$('arrival').disabled=!staffMode;
  if(staffMode){$('arrival').max=result.time;$('arrival').value=result.time}
  $('worker').hidden=$('name').disabled=result.hasName;
  $('geoBox').hidden=$('limit').hidden=staffMode;
  $('locate').hidden=result.saved;
  $('reuseNote').hidden=!result.saved;
  if(result.saved&&!staffMode)$('geoText').textContent='Al registrar verificaremos que estés a 20 m o menos.';
  message('dniStatus');
  $('dni').blur();
 }catch(e){if(sequence===current){message('formError',e.message);message('dniStatus')}}
 finally{if(sequence===current){pending=false;showNext()}}
}
const geoDialog=$('geoDialog');
const appleMobile=/iPhone|iPad|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const embedded=/FBAN|FBAV|Instagram|; wv\)|WhatsApp|Line\//i.test(navigator.userAgent);
const helpText='Toca el botón de ubicación y elige Permitir. Si ya diste permiso, el navegador puede obtener tu ubicación sin volver a preguntar.';
function gpsIssue(kind,detail){
 const reasons={
  blocked:'El teléfono o el navegador no permite el acceso. Revisa los permisos de la página y de la aplicación.',
  browser:'Abre el enlace directamente en Chrome o Safari. Esta ventana no ofrece acceso a la ubicación.',
  signal:'No se obtuvo una posición. Activa la ubicación precisa y prueba cerca de un espacio abierto.',
  timeout:'La ubicación tardó demasiado. Comprueba el GPS y los permisos e inténtalo de nuevo.',
  accuracy:'La ubicación aún no es precisa. Activa la ubicación precisa y prueba al aire libre.'
 };
 return Object.assign(Error(detail||reasons[kind]),{gps:kind});
}
function geoFailure(e){
 return gpsIssue(e?.code===1||e?.name==='SecurityError'?'blocked':e?.code===3?'timeout':'signal');
}
function showGPSHelp(reason){
 if(staffMode)return;
 $('geoReason').textContent=reason||helpText;
 $('appleGuide').open=appleMobile;$('androidGuide').open=!appleMobile;
 $('siteLink').hidden=true;message('copyStatus');
 $('nativeSlot').hidden=true;$('nativeSlot').replaceChildren();
 if('HTMLGeolocationElement' in window&&window.isSecureContext){
  const control=document.createElement('geolocation');
  control.setAttribute('accuracymode','precise');
  control.addEventListener('location',()=>{
   if(!geoDialog.open||busy||staffMode||!control.isConnected)return;
   if(control.position)retryLocation(control.position);
   else $('geoReason').textContent=geoFailure(control.error).message;
  });
  $('nativeSlot').append(control);$('nativeSlot').hidden=false;
 }
 if($('nativeSlot').hidden)$('nativeSlot').after($('retryGeo'));
 else $('copyStatus').after($('retryGeo'));
 if(!geoDialog.open)geoDialog.showModal();
 geoDialog.scrollTop=0;
}
$('closeGeo').onclick=()=>geoDialog.close();
geoDialog.onclose=()=>{if(!geoDialog.open)$('nativeSlot').replaceChildren()};
$('geoHelp').onclick=()=>showGPSHelp(embedded?'Este navegador integrado puede bloquear la ubicación. Abre el enlace en Chrome o Safari.':helpText);
$('copySite').onclick=async()=>{
 const url=location.origin+'/';
 try{await navigator.clipboard.writeText(url);message('copyStatus','Enlace copiado. Pégalo en Chrome o Safari.')}
 catch{$('siteLink').hidden=false;$('siteLink').value=url;$('siteLink').select();message('copyStatus','Mantén pulsado el enlace para copiarlo.')}
};
function getGPS(initial){
 if(staffMode||!person)throw Error('Selecciona el perfil de operario.');
 return new Promise((resolve,reject)=>{
  if(!window.isSecureContext||document.featurePolicy?.allowsFeature?.('geolocation')===false)return reject(gpsIssue('browser'));
  let gps;
  try{gps=navigator.geolocation}catch{return reject(gpsIssue('browser'))}
  if(typeof gps?.getCurrentPosition!=='function')return reject(gpsIssue('browser'));
  const options={enableHighAccuracy:true,maximumAge:0,timeout:20000};
  let finished=false,watch=null,best=Infinity,refining=false;
  function stop(){
   if(finished)return false;
   finished=true;clearTimeout(timer);
   if(watch!==null)gps.clearWatch(watch);
   return true;
  }
  function fail(error){if(stop())reject(error)}
  function timeout(){
   fail(Number.isFinite(best)?gpsIssue('accuracy','Precisión de '+Math.ceil(best)+' m. Se necesitan 20 m o menos. Activa la ubicación precisa y prueba al aire libre.'):gpsIssue('timeout'));
  }
  const timer=setTimeout(timeout,30000);
  function receive(position){
   if(finished)return;
   const c=position?.coords;
   if(!c||![c.latitude,c.longitude,c.accuracy].every(Number.isFinite)||c.accuracy<=0)return fail(gpsIssue('signal'));
   if(c.accuracy<=20){
    if(stop())resolve({lat:c.latitude,lon:c.longitude,accuracy:c.accuracy});
    return;
   }
   best=Math.min(best,c.accuracy);
   if(!$('details').hidden)$('geoText').textContent='Mejorando la precisión del GPS… '+Math.ceil(best)+' m';
   if(refining)return;
   refining=true;
   if(!gps.watchPosition||!gps.clearWatch)return timeout();
   try{
    watch=gps.watchPosition(receive,e=>{if(e.code===1)fail(geoFailure(e));else if(e.code===3)timeout()},options);
    if(finished)gps.clearWatch(watch);
   }catch(e){fail(geoFailure(e))}
  }
  // Ask synchronously during the tap. Do not wait for a permission query or a network round trip.
  try{
   if(initial)receive(initial);
   else gps.getCurrentPosition(receive,e=>fail(geoFailure(e)),options);
  }catch(e){fail(geoFailure(e))}
 });
}
function lock(value){
 busy=value;
 for(const el of document.querySelectorAll('#changeDni,#next,#locate,#geoHelp,#openAdmin,#edit,#send'))el.disabled=value;
 $('arrival').disabled=value||!staffMode;
 $('name').disabled=value||!person||person.hasName;
 showNext();
}
async function checkGPS(initial){
 proof=null;stateGPS('','Buscando ubicación','Si aparece un aviso, elige Permitir.','Esperar');
 try{
  const geo=await getGPS(initial);
  stateGPS('','Ubicación recibida','Comprobando el radio de 20 m…','Esperar');
  const s=await api('check',{geo,dni:person.dni,ticket:person.ticket});
  proof={...s,until:Date.now()+590000};
  stateGPS('ok','Ubicación verificada',s.distance+' m de la obra · '+fmtTime(s.time),'Repetir');
  return geo;
 }catch(e){
  stateGPS('bad',e.gps?'Ubicación pendiente':'Ubicación recibida',e.message,'Reintentar');
  if(e.gps)showGPSHelp(e.message);
  throw e;
 }
}
async function retryLocation(initial){
 if(busy||staffMode||!person)return;
 if(geoDialog.open)geoDialog.close();
 lock(true);message('formError');
 try{
  if($('sign').hidden)await checkGPS(initial);
  else{
   await getGPS(initial);
   message('signError','Ubicación disponible. Pulsa Registrar asistencia para enviar tu firma.');
  }
 }catch(e){
  if(!$('sign').hidden){message('signError',e.message);if(e.gps)showGPSHelp(e.message)}
 }finally{lock(false)}
}
$('locate').onclick=()=>retryLocation();
$('retryGeo').onclick=()=>retryLocation();
function step(second){
 $('details').hidden=second;$('sign').hidden=!second;
 $('intro').textContent=second?'Registra tu firma para esta y tus próximas entradas.':person?'Comprueba tus datos antes de continuar.':'Ingresa tu DNI para identificarte.';
 if(innerWidth<801)window.scrollTo({top:0,behavior:'smooth'});
}
function receipt(data){
 $('doneName').textContent=person.label||$('name').value.trim();$('receipt').replaceChildren();
 for(const [label,val] of [['Fecha',fmtDate(data.date)],['Entrada',fmtTime(data.arrival)],['Salida prevista',data.departure==='--'?'Sin horario':fmtTime(data.departure)],['Estado',data.status+(data.trial?' · Prueba':'')],['Firma',data.reused?'Guardada anteriormente':'Registrada hoy']]){
  const row=document.createElement('div'),dt=document.createElement('dt'),dd=document.createElement('dd');dt.textContent=label;dd.textContent=val;row.append(dt,dd);$('receipt').append(row)
 }
 $('progress').hidden=$('sign').hidden=$('details').hidden=true;$('done').hidden=false;
 session=null;proof=null;person=null;$('details').reset();clearSign();$('who').textContent=$('when').textContent='';
 window.scrollTo(0,0);
}
$('details').onsubmit=async e=>{
 e.preventDefault();if(!ready||busy||pending)return;
 if(!person)return lookup();
 if(person.dni!==$('dni').value||person.date!==localDay()){newEntry();message('formError','Vuelve a ingresar tu DNI.');return}
 const prior=person.saved;
 const payload={dni:person.dni,ticket:person.ticket,role:person.role,reuse:prior};
 if(staffMode)payload.arrival=$('arrival').value;
 if(!person.hasName)payload.name=$('name').value.trim().replace(/\s+/g,' ');
 message('formError');lock(true);
 const restore=wait($('next'),prior?'Registrando…':'Verificando…');
 try{
  if(payload.name!==undefined&&(payload.name.length<5||!payload.name.includes(' ')||!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(payload.name)))throw Error('Escribe tus apellidos y nombres completos.');
  if(!staffMode){
   if(prior||!proof||proof.until<=Date.now()||proof.date!==localDay())payload.geo=await checkGPS();
   payload.proof=proof.proof;
  }
  if(prior){
   payload.consent=true;
   receipt(await api('register',payload));
   return;
  }
  session=payload;
  const time=staffMode?payload.arrival:proof.time;
  $('who').textContent=person.label||payload.name;
  $('when').textContent=fmtDate(person.date)+' · Entrada '+fmtTime(time)+' · DNI '+payload.dni;
  $('terms').textContent='Confirmo mis datos y autorizo guardar mi firma para esta asistencia y reutilizarla cuando registre futuras entradas.'+(staffMode?'':' Autorizo verificar mi ubicación al marcar.');
  message('signError');step(true);
 }catch(e){if(staffMode||$('geoText').textContent!==e.message)message('formError',e.message)}
 finally{restore();lock(false)}
};
$('edit').onclick=()=>{if(!busy){session=null;$('consent').checked=false;step(false)}};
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
  receipt(await api('register',payload));
 }catch(e){if(e.gps)showGPSHelp(e.message);message('signError',e.message+(e.status===403?' Pulsa Editar para volver a identificarte.':''))}
 finally{restore();lock(false)}
};
$('reset').onclick=()=>{newEntry();syncTime();$('dni').focus()};
