'use strict';const $=id=>document.getElementById(id);let records=[];
async function api(action,body,date){const response=await fetch('/api/attendance?action='+action+(date?'&date='+encodeURIComponent(date):''),body===undefined?{cache:'no-store'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});let d;try{d=await response.json()}catch{throw Error('Servidor no disponible.')}if(!response.ok){const e=Error(d.error||'Error del servidor');e.status=response.status;throw e}return d}
function displayError(id,text){$(id).textContent=text;$(id).hidden=false}
function loginView(){if($('signatureDialog').open)$('signatureDialog').close();$('fullSignature').removeAttribute('src');records=[];$('records').replaceChildren();$('loginCard').hidden=false;$('dashboard').hidden=true;$('logout').hidden=true}
function dashboardView(){$('loginCard').hidden=true;$('dashboard').hidden=false;$('logout').hidden=false}
function today(){return new Intl.DateTimeFormat('en-CA',{timeZone:'America/Lima',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())}
function textCell(row,text,cls){const c=document.createElement('td');c.textContent=text;if(cls)c.className=cls;row.append(c);return c}
function render(){
 $('total').textContent=records.length;$('ontime').textContent=records.filter(r=>r.status==='Puntual').length;$('late').textContent=records.filter(r=>r.status==='Tardanza').length;$('staffCount').textContent=records.filter(r=>r.role==='staff').length;
 const q=$('search').value.trim().toLocaleUpperCase('es'),role=$('role').value,state=$('state').value;const visible=records.filter(r=>(!q||r.name.includes(q)||r.dni.includes(q))&&(!role||r.role===role)&&(!state||r.status===state));
 $('rowCount').textContent=visible.length+' de '+records.length+' registros';$('records').replaceChildren();$('empty').hidden=visible.length!==0;for(const r of visible){const row=document.createElement('tr');textCell(row,r.name);textCell(row,r.dni);textCell(row,r.role==='staff'?'Staff':'Operario');textCell(row,r.arrival);textCell(row,r.departure);const td=textCell(row,''),status=document.createElement('span');status.className='status '+r.status;status.textContent=r.status;td.append(status);textCell(row,r.distance+' m (±'+r.accuracy+' m)');const sign=textCell(row,''),btn=document.createElement('button');btn.type='button';btn.className='textbutton';btn.textContent='Ver firma';btn.onclick=async()=>{try{
 const result=await api('signature&at='+encodeURIComponent(r.registeredAt)+'&ref='+r.ref,undefined,r.date);
 $('signatureName').textContent=r.name;$('fullSignature').src=result.signature;$('signatureDialog').showModal()
 }catch(e){if(e.status===401)loginView();else displayError('dashError',e.message)}};sign.append(btn);$('records').append(row)}
}
let refreshId=0;async function load(){const id=++refreshId;const date=$('date').value;if(!date)return;$('dashError').hidden=true;$('pdf').href='/api/attendance?action=pdf&date='+encodeURIComponent(date);try{const data=await api('records',undefined,date);if(id!==refreshId)return;records=data.records;dashboardView();render()}catch(e){if(e.status===401){loginView();return}records=[];render();if($('dashboard').hidden)displayError('loginError',e.message);else displayError('dashError',e.message)}}
$('date').value=today();$('date').max=today();
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('loginError').hidden=true;try{await api('login',{password:$('password').value});$('password').value='';await load()}catch(e){displayError('loginError',e.message)}});
$('logout').onclick=async()=>{try{await api('logout',{});loginView()}catch(e){displayError('dashError',e.message)}};
$('date').onchange=load;$('refresh').onclick=load;['search','role','state'].forEach(id=>$(id).addEventListener('input',render));$('closeDialog').onclick=()=>{$('signatureDialog').close();$('fullSignature').removeAttribute('src')};load();api('status').then(d=>$('projectName').textContent=d.project).catch(()=>{});
