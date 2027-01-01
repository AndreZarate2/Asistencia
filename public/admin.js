'use strict';
(()=>{
let rows=[],filter='',active=false,revision=0,working=false;
const modal=$('login');
const clearDialog=$('clearDialog');
let snapshot=null,clearing=false;
function askRemoval(r){
 if(!active||working||r.date!==$('date').value||clearing)return;
 snapshot={date:r.date,at:r.registeredAt,ref:r.ref};
 $('clearDetail').textContent=r.name+' · DNI '+r.dni+' · '+fmtDate(r.date)+' a las '+fmtTime(r.arrival)+'.';
 message('clearError');clearDialog.showModal();$('cancelClear').focus();
}
$('cancelClear').onclick=()=>clearDialog.close();
clearDialog.oncancel=e=>{if(clearing)e.preventDefault()};
$('confirmClear').onclick=async()=>{
 if(!active||clearing||!clearDialog.open||!snapshot||working||snapshot.date!==$('date').value)return;
 const current=snapshot;
 clearing=true;$('cancelClear').disabled=true;message('clearError');
 const restore=wait($('confirmClear'),'Eliminando…');
 try{
  const result=await api('removeEntry',{...current,confirm:true});
  if(!active)return;
  clearDialog.close();
  $('viewSignature').close();$('picture').removeAttribute('src');
  await load();
  if(active&&$('date').value===result.date)message('deletedNotice','Se eliminó una asistencia del '+fmtDate(result.date)+'.');
 }catch(e){
  if(!active)return;
  if(e.status===401){leave();signin();message('loginError','Tu sesión venció. Vuelve a entrar.')}
  else if(e.status===409){clearDialog.close();await load();if(active)message('dashError',e.message)}
  else message('clearError',e.message);
 }finally{clearing=false;$('cancelClear').disabled=false;restore()}
};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
modal.onclose=()=>{$('password').value='';$('password').type='password';document.querySelector('[data-toggle=password]').innerHTML=icon('Eye');message('loginError')};
$('viewSignature').onclose=()=>{$('picture').removeAttribute('src');$('signatureName').textContent=''};
function signin(){modal.showModal();$('password').focus()}
$('openAdmin').onclick=signin;
$('loginForm').onsubmit=async e=>{
 e.preventDefault();message('loginError');const restore=wait($('enter'),'Ingresando…');
 try{
  const password=$('password').value.trim();
  if(!password || /^\d{8}$/.test(password))throw Error('Usa la contraseña de administrador. El DNI es solo para el registro de asistencia.');
  await api('login',{password});
  if(!modal.open){await api('logout',{});return}
  modal.close();newEntry();active=true;
  $('main').hidden=$('openAdmin').hidden=true;$('panel').hidden=$('logout').hidden=false;
  $('date').value=$('date').max=localDay();window.scrollTo(0,0);await load();
 }catch(e){message('loginError',e.message)}finally{restore()}
};
const editor=$('profileDialog');
let loadedProfile=null;
function resetProfile(){
 loadedProfile=null;$('profileFields').hidden=$('profileName').disabled=true;
 $('profileName').value='';$('newSignature').checked=false;
 $('profileSubmit').textContent='Consultar DNI';message('profileError');
}
$('openProfile').onclick=()=>{
 $('profileForm').reset();resetProfile();editor.showModal();$('profileDni').focus();
};
editor.onclose=()=>{$('profileForm').reset();resetProfile()};
$('profileDni').oninput=resetProfile;
$('profileForm').onsubmit=async e=>{
 e.preventDefault();message('profileError');
 const dni=$('profileDni').value;
 const editing=loadedProfile?.dni===dni;
 $('profileSubmit').disabled=$('profileDni').disabled=true;
 try{
  if(!editing){
   const data=await api('manageProfile',{lookup:true,dni});
   if(!active||!editor.open||$('profileDni').value!==dni)return;
   loadedProfile={...data,dni};$('profileFields').hidden=false;
   $('profileName').disabled=data.staff;$('profileName').value=data.name;
   $('newSignature').checked=!data.signed;$('profileSubmit').textContent='Guardar cambios';
  }else{
   await api('manageProfile',{dni,name:$('profileName').value,version:loadedProfile.version,reset:$('newSignature').checked});
   editor.close();if(active)$('modeLabel').textContent='Perfil actualizado para las próximas entradas';
  }
 }catch(e){if(e.status===401){leave();signin()}else message('profileError',e.message)}
 finally{$('profileSubmit').disabled=$('profileDni').disabled=false}
};
const config=$('settingsDialog');
let savedRevision;
config.onclose=()=>{$('settingsForm').reset();$('name1').textContent=$('name2').textContent='';message('settingsError')};
$('openSettings').onclick=async()=>{
 const restore=wait($('openSettings'),'Cargando…');
 try{
  const cfg=await api('settings');
  if(!active)return;
  savedRevision=cfg.revision;
  $('trial').checked=cfg.trial;
    cfg.names.forEach((name,i)=>{
    $('name'+(i+1)).textContent=name;
    $('id'+(i+1)).placeholder=cfg.linked?.[i]?'DNI vinculado · Cambiar':'Vincular DNI de 8 dígitos';
  });
  $('accessLabel').textContent=cfg.dniAccess?'DNI de Staff':'Vincular DNI de Staff';
  config.showModal();
 }catch(e){if(e.status===401){leave();signin()}else message('dashError',e.message)}finally{restore()}
};
$('settingsForm').onsubmit=async e=>{
 e.preventDefault();message('settingsError');
 const ids=[$('id1').value.trim(),$('id2').value.trim()];
 const body={revision:savedRevision,trial:$('trial').checked};
 if(ids.some(Boolean)){
  if(ids[0]===ids[1]||ids.some(v=>v!==''&&!/^\d{8}$/.test(v)))return message('settingsError','Verifica que cada DNI tenga 8 dígitos y sea distinto.');
  body.ids=ids;
 }
 const restore=wait($('saveSettings'),'Guardando…');
 try{
  const cfg=await api('settings',body);
  config.close();setMode(cfg);newEntry();
  $('modeLabel').textContent='Guardado · '+$('modeLabel').textContent;
 }catch(e){if(e.status===401){leave();signin()}else message('settingsError',e.message)}finally{restore()}
};
function leave(){
 config.close();editor.close();clearDialog.close();snapshot=null;message('deletedNotice');
 active=false;++revision;working=false;rows=[];filter='';$('query').value=$('filterRole').value='';
 $('viewSignature').close();$('records').replaceChildren();$('pdf').removeAttribute('href');$('panel').hidden=$('logout').hidden=true;
 $('main').hidden=$('openAdmin').hidden=false;window.scrollTo(0,0);
}
async function logout(){
 leave();try{await api('logout',{})}catch{message('service','No pudimos cerrar la sesión en el servidor. Revisa tu conexión y cierra el navegador.')}}
$('logout').onclick=$('back').onclick=logout;
function cell(row,label,value){
 const td=document.createElement('td');td.dataset.label=label;td.textContent=value;row.append(td);return td
}
async function view(r,button){
 const restore=wait(button,'');
 try{
  const result=await api('signature',undefined,{date:r.date,at:r.registeredAt,ref:r.ref});
  if(!active||$('date').value!==r.date)return;
  $('signatureName').textContent=r.name+' · '+fmtDate(r.date);$('picture').src=result.signature;$('viewSignature').showModal()
 }catch(e){if(e.status===401){leave();signin()}else message('dashError',e.message)}finally{restore()}
}
const simple=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
function render(){
 $('total').textContent=rows.length;
 for(const [id,key] of [['onTime','Puntual'],['late','Tardanza'],['staffCount','Staff']])$(id).textContent=rows.filter(r=>r.status===key).length;
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.filter===filter));
 const q=simple($('query').value.trim()),role=$('filterRole').value;
 const visible=rows.filter(r=>(!filter||r.status===filter)&&(!role||r.role===role)&&(!q||simple(r.name).includes(q)||r.dni.includes(q)));
 $('count').textContent=visible.length+' de '+rows.length+' registros';
 $('empty').hidden=!!visible.length;
 $('emptyText').textContent=rows.length?'Ningún registro coincide con el filtro.':'No hay asistencias para esta fecha.';
 $('records').replaceChildren();
 for(const r of visible){
  const tr=document.createElement('tr');const title=cell(tr,'',r.name);
  const sub=document.createElement('small');sub.textContent=(r.role==='staff'?'Staff':'Operario')+(r.trial?' · Prueba':'');title.append(sub);
  cell(tr,'DNI',r.dni);cell(tr,'Entrada',r.arrival);cell(tr,'Salida prevista',r.departure);
  const tag=document.createElement('span');tag.className='tag '+r.status;tag.textContent=r.status;cell(tr,'Estado','').append(tag);
  cell(tr,'GPS',r.role==='staff'?'No aplica':r.distance+' m');
  const button=document.createElement('button');button.className='link';button.textContent='Ver firma';button.onclick=()=>view(r,button);const sig=cell(tr,'Firma','');sig.append(button);
  if(r.reused){const note=document.createElement('small');note.textContent='Reutilizada';sig.append(note)}
  const remove=document.createElement('button');remove.type='button';remove.className='removeOne';remove.innerHTML=icon('Trash2')+'Eliminar';
  remove.setAttribute('aria-label','Eliminar asistencia de '+r.name);remove.onclick=()=>askRemoval(r);
  cell(tr,'Acción','').append(remove);$('records').append(tr)
 }
}
async function load(quiet=false){
 if(!active)return;
 snapshot=null;if(!quiet)message('deletedNotice');
 const id=++revision,day=$('date').value||localDay();working=true;
 $('date').max=localDay();$('date').value=day;$('dayText').textContent=fmtDate(day);$('forward').disabled=$('today').disabled=day>=localDay();
 if(!quiet){rows=[];render();$('emptyText').textContent='Cargando registros…';$('sync').textContent='';$('pdf').removeAttribute('href');$('pdf').setAttribute('aria-disabled','true')}
 message('dashError');$('refresh').disabled=true;$('refresh').setAttribute('aria-busy','true');
 try{
  const data=await api('records',undefined,{date:day});if(id!==revision||!active)return;
  rows=data.records;

  render();$('pdf').href='/api/attendance?action=pdf&date='+encodeURIComponent(data.date);$('pdf').removeAttribute('aria-disabled');
  $('sync').textContent='Actualizado a las '+fmtTime(hhmm(now()))+' · El PDF incluye todas las asistencias del '+fmtDate(data.date)+'.';
 }catch(e){
  if(id!==revision||!active)return;
  if(e.status===401){leave();signin();message('loginError','Tu sesión venció. Vuelve a entrar.');return}
  message('dashError',e.message);if(!quiet)$('emptyText').textContent='No se pudieron cargar las asistencias.';
 }finally{if(id===revision){working=false;$('refresh').disabled=false;$('refresh').removeAttribute('aria-busy')}}
}
function dayChange(delta){
 const day=new Date(($('date').value||localDay())+'T12:00:00Z');day.setUTCDate(day.getUTCDate()+delta);
 const d=day.toISOString().slice(0,10);$('date').value=d>localDay()?localDay():d;load()
}
$('previous').onclick=()=>dayChange(-1);$('forward').onclick=()=>dayChange(1);
$('today').onclick=()=>{$('date').value=localDay();load()};
$('date').onchange=()=>dayChange(0);$('date').onclick=()=>{try{$('date').showPicker()}catch{}};$('refresh').onclick=()=>load();
$('query').oninput=render;$('filterRole').onchange=()=>{filter='';render()};
document.querySelectorAll('[data-filter]').forEach(btn=>btn.onclick=()=>{filter=btn.dataset.filter;$('filterRole').value='';render()});
setInterval(()=>{if(active&&!working&&!clearing&&!clearDialog.open&&!document.hidden&&$('date').value===localDay())load(true)},60000);
window.addEventListener('pagehide',()=>{if(active)leave()});
})();
