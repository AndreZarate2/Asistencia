const crypto=require('node:crypto');
const {local,location,normalize,schedule,staff,center,fail}=require('../lib/rules');
const redisUrl=()=>process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL;
const TOKEN=()=>process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
const SECRET=()=>process.env.SESSION_SECRET;
const supabase=require('../lib/supabase');
const store=supabase.enabled()?supabase.database():require('../lib/blob-store').storage();
const useStore=()=>supabase.enabled()||Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const configured=()=>Boolean((useStore()||(redisUrl()&&TOKEN()))&&SECRET()?.length>=32&&process.env.ADMIN_PASSWORD?.length>=12&&process.env.STAFF_1_NAME&&process.env.STAFF_2_NAME&&process.env.SITE_LAT&&process.env.SITE_LON&&Number.isFinite(center().lat)&&Math.abs(center().lat)<=90&&Number.isFinite(center().lon)&&Math.abs(center().lon)<=180&&process.env.PROJECT_NAME&&process.env.PDF_TEMPLATE_BASE64);
function hash(s){return crypto.createHmac('sha256',SECRET()).update(s).digest('hex')}
function equal(a,b){if(typeof a!=='string'||typeof b!=='string')return false;return crypto.timingSafeEqual(crypto.createHash('sha256').update(a).digest(),crypto.createHash('sha256').update(b).digest())}
function signed(data){const raw=Buffer.from(JSON.stringify(data)).toString('base64url');return raw+'.'+hash(raw)}
function verify(token,kind){try{const [raw,tag]=String(token||'').split('.');if(!equal(tag,hash(raw)))return null;const v=JSON.parse(Buffer.from(raw,'base64url'));return v.kind===kind&&Date.now()<v.exp?v:null}catch{return null}}
function key(){return crypto.createHash('sha256').update('attendance-storage:'+SECRET()).digest()}
function encrypt(v){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key(),iv);const b=Buffer.concat([c.update(JSON.stringify(v)),c.final()]);return Buffer.concat([iv,c.getAuthTag(),b]).toString('base64')}
function decrypt(v){const b=Buffer.from(v,'base64'),d=crypto.createDecipheriv('aes-256-gcm',key(),b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return JSON.parse(Buffer.concat([d.update(b.subarray(28)),d.final()]).toString())}
async function redis(...args){
 const r=await fetch(redisUrl(),{method:'POST',headers:{Authorization:'Bearer '+TOKEN(),'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Storage unavailable');const j=await r.json();if(j.error)throw Error('Storage error');return j.result
}
const settingsKey='asistencia:settings:v1';
function decodeSettings(raw){
 const cfg=raw?decrypt(raw):{trial:process.env.OPEN_TRIAL_DEFAULT==='true',revision:0};
 const defaults=[1,2].map(n=>process.env['STAFF_'+n+'_DNI']).map(dni=>/^\d{8}$/.test(dni)?staffCode(dni):null);
 // Before migration only the first profile had a provisioned DNI.
 const previous=cfg.defaults||[defaults[0],null];
 cfg.ids=defaults.map((value,i)=>value&&value!==previous[i]?value:(cfg.ids?.[i]||value));
 cfg.defaults=defaults;
 return cfg;
}
async function settings(){return decodeSettings(useStore()?await store.settings():await redis('GET',settingsKey))}
function publicSettings(cfg){return {trial:cfg.trial,dniAccess:cfg.ids.some(Boolean),partial:cfg.ids.filter(Boolean).length===1}}
function privateSettings(cfg){return {...publicSettings(cfg),names:Object.values(staff()),linked:cfg.ids.map(Boolean),revision:cfg.revision}}
function staffCode(dni){return hash('staff-access:'+dni)}
async function configure(b){
 if(typeof b.trial!=='boolean'||!Number.isSafeInteger(b.revision))fail('Revisa la configuración.');
 const ids=b.ids;
 if(ids!==undefined&&(!Array.isArray(ids)||ids.length!==2||ids.some(x=>typeof x!=='string'||(x!==''&&!/^\d{8}$/.test(x)))))fail('Cada DNI debe tener 8 dígitos.');
 let next;
 function edit(raw){
  const cfg=decodeSettings(raw);
  if(cfg.revision!==b.revision)fail('La configuración cambió. Vuelve a abrirla.',409);
  next={...cfg,revision:cfg.revision+1,trial:b.trial};
  if(ids)next.ids=ids.map((dni,i)=>dni?staffCode(dni):cfg.ids[i]);
  if(next.ids[0]&&equal(next.ids[0],next.ids[1]))fail('Los dos integrantes deben tener DNI diferentes.');
  return encrypt(next);
 }
 if(useStore())await store.configure(edit);
 else{
  const old=await redis('GET',settingsKey),value=edit(old);
  const changed=await redis('EVAL',"if (redis.call('GET',KEYS[1]) or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1",1,settingsKey,old||'',value);
  if(changed!==1)fail('La configuración cambió. Vuelve a abrirla.',409);
 }
 return privateSettings(next);
}
const requests=new Map();
async function rate(req,scope,limit,seconds){
 const ip=String(req.headers['x-forwarded-for']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
 const k='asistencia:r:'+scope+':'+hash(ip);
 if(useStore()){
  if(scope==='login'||scope==='identity')return store.limit(hash(k),limit,seconds);
  const now=Date.now();
  if(requests.size>5000)requests.clear();
  let item=requests.get(k);
  if(!item||item.until<=now){item={count:0,until:now+seconds*1000};requests.set(k,item)}
  if(++item.count>limit)fail('Demasiados intentos. Reintenta en unos minutos.',429);
  return;
 }
 const hits=await redis('EVAL',"local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('EXPIRE',KEYS[1],ARGV[1]); end; return n",1,k,seconds);
 if(hits>limit)fail('Demasiados intentos. Espera unos minutos y vuelve a intentar.',429)
}
function body(req){let b=req.body;if(typeof b==='string') {try{b=JSON.parse(b)}catch{fail('Solicitud inválida')}};if(!b||typeof b!=='object')fail('Solicitud inválida');return b}
function adminVersion(){return hash('admin-version:'+process.env.ADMIN_PASSWORD)}
function admin(req){const raw=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('ar_session='))?.slice(11);if(!equal(verify(raw,'admin')?.version,adminVersion()))fail('Inicia sesión como administrador.',401)}
function cookie(value,maxAge){return 'ar_session='+value+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+maxAge}
function datestring(value){if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||isNaN(Date.parse(value))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)fail('Fecha inválida.');return value}
function jpg(sig){
 if(typeof sig!=='string'||sig.length>180000||!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(sig))fail('Firma inválida. Dibuja o sube una imagen válida.');
 const b=Buffer.from(sig.split(',')[1],'base64');if(b.length<200||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)fail('Imagen de firma inválida.');
 // Parse JPEG dimensions and restrict huge/invalid images before storing.
 let i=2;while(i+4<b.length){if(b[i++]!==255)break;while(b[i]===255)i++;const m=b[i++];if(m===0xda||m===0xd9)break;const len=b.readUInt16BE(i);if(len<2||i+len>b.length)break;
 if([0xc0,0xc1,0xc2].includes(m)&&len>=8){const h=b.readUInt16BE(i+3),w=b.readUInt16BE(i+5);if(h<1||w<1||h>1000||w>1500)fail('Firma demasiado grande.');return sig}i+=len
 }fail('No se pudo validar la firma.')
}
async function storedRows(date){
 return (useStore()?await store.entries(date):await redis('HVALS','asistencia:day:'+date))||[];
}
function validDni(dni){
 if(typeof dni!=='string'||!/^\d{8}$/.test(dni))fail('Ingresa un DNI de 8 dígitos.');
 return dni;
}
function validName(s){
 const name=normalize(s);
 if(name.length<5||name.length>100||name.split(' ').length<2||!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(name))fail('Ingresa tus apellidos y nombres completos.');
 if(Object.values(staff()).map(normalize).includes(name))fail('Verifica el DNI que corresponde a este nombre.');
 return name;
}
function profileKey(dni){return hash('profile:'+dni)}
function makeProfile(r){
 return {dni:r.dni,staffId:r.staffId||null,name:normalize(r.name),signature:r.signature,created:r.registeredAt,version:crypto.randomUUID()};
}
function fromHistory(item){
 const r=decrypt(item);
 if(!r.signature||!r.name||!/^\d{8}$/.test(r.dni))return;
 return {key:profileKey(r.dni),value:encrypt(makeProfile(r))};
}
async function profileFor(dni,id){
 const k=profileKey(dni);
 const raw=useStore()?await store.profile(k):await redis('GET','asistencia:profile:'+k);
 if(!raw)return null;
 const p=decrypt(raw);
 return p.dni===dni&&p.staffId===id?p:null;
}
async function saveProfile(p,previous){
 const k=profileKey(p.dni);
 const edit=raw=>{
  const current=raw?decrypt(raw):null;
  if((current?.staffId===p.staffId?current?.version:undefined)!==previous?.version)
   fail('Los datos cambiaron. Verifica el DNI nuevamente.',409);
  return encrypt(p);
 };
 if(useStore())await store.editProfile(k,edit);
 else{
  const key='asistencia:profile:'+k,old=await redis('GET',key),value=edit(old);
  const ok=await redis('EVAL',"if (redis.call('GET',KEYS[1]) or '')~=ARGV[1] then return 0 end; redis.call('SET',KEYS[1],ARGV[2]); return 1",1,key,old||'',value);
  if(!ok)fail('El perfil cambió. Verifica el DNI nuevamente.',409);
 }
}
async function identify(dni){
 validDni(dni);
 const cfg=await settings(),i=cfg.ids.indexOf(staffCode(dni));
 const id=i<0?null:'staff'+(i+1),role=id?'staff':'operario';
 const p=await profileFor(dni,id);
 const name=id?normalize(staff()[id]):p?.name||'';
 const stamp=hash(JSON.stringify([dni,id,cfg.revision,p?.version]));
 return {cfg,id,role,p,name,stamp};
}
function checkTicket(ticket,identity,now){
 const t=verify(ticket,'identity');
 if(!t||t.date!==now.date||!equal(t.stamp,identity.stamp))fail('Los datos cambiaron o venció la consulta. Vuelve a ingresar tu DNI.',409);
}
function rowRef(date,item){return hash('entry:'+date+':'+item)}
async function removeEntry(b){
 const date=datestring(b.date);
 if(b.confirm!==true||typeof b.ref!=='string'||!b.ref||typeof b.at!=='string')fail('Confirma la asistencia que deseas eliminar.');
 const match=item=>equal(rowRef(date,item),b.ref)&&decrypt(item).registeredAt===b.at;
 if(useStore())await store.removeEntry(date,match);
 else{
  const item=(await storedRows(date)).find(match);
  if(!item)fail('La asistencia ya no existe o cambió.',409);
  const r=decrypt(item);
  const script=`if redis.call('HGET',KEYS[1],ARGV[1])~=ARGV[2] then return 0 end
   redis.call('HDEL',KEYS[1],ARGV[1])
   if ARGV[3]~='' and redis.call('HGET',KEYS[2],ARGV[3])==ARGV[1] then redis.call('HDEL',KEYS[2],ARGV[3]) end
   return 1`;
  if(await redis('EVAL',script,2,'asistencia:day:'+date,'asistencia:staff:'+date,hash('dni:'+r.dni),item,r.staffId||'')!==1)fail('La asistencia cambió.',409);
 }
 return {date,deleted:1};
}
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 const send=(status,v)=>res.status(status).json(v);
 const action=String(req.query?.action||'status');
 try{
  if(configured()&&supabase.enabled())await store.initialize(fromHistory);
  if(action==='status'&&req.method==='GET'){
   if(configured()&&useStore())await store.health();
   return send(200,{ready:configured(),...(configured()?publicSettings(await settings()):{}),project:process.env.PROJECT_NAME||'Control de obra',...local()});
  }
  if(!configured())fail('La aplicación todavía necesita una base de datos privada y credenciales de administración. No se guardó ningún registro.',503);
  if(action==='settings'&&req.method==='GET'){admin(req);return send(200,privateSettings(await settings()))}
  if(req.method==='POST'){
   if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Se requiere JSON.',415);
   const origin=req.headers.origin,host=req.headers.host;if(origin&&new URL(origin).host!==host&&new URL(origin).host!==req.headers['x-forwarded-host'])fail('Origen no permitido.',403);
   if(action==='removeEntry'){admin(req);return send(200,await removeEntry(body(req)))}
   if(action==='settings'){admin(req);return send(200,await configure(body(req)))}
   if(action==='manageProfile'){
    admin(req);
    const b=body(req),{p,id,name}=await identify(b.dni);
    if(!p)fail('No hay un perfil guardado para este DNI.',404);
    if(b.lookup===true)return send(200,{name,staff:!!id,signed:!!p.signature,version:p.version});
    if(b.version!==p.version)fail('El perfil cambió. Vuelve a consultarlo.',409);
    const updated={...p,name:id?name:validName(b.name),version:crypto.randomUUID(),updated:new Date().toISOString()};
    if(b.reset===true)updated.signature=null;
    await saveProfile(updated,p);
    return send(200,{ok:true});
   }
   if(action==='identify'){
    await rate(req,'identity',45,300);
    const {role,name,p,stamp}=await identify(body(req).dni);
    const now=local();
    const label=name?name.split(' ').map((word,i)=>i===0?word:word[0]+'.').join(' '):'';
    return send(200,{role,label,hasName:!!name,saved:!!p?.signature,time:now.time,date:now.date,
     ticket:signed({kind:'identity',stamp,date:now.date,exp:Date.now()+15*60*1000})});
   }
   if(action==='check'){
    await rate(req,'check',60,300);
    const b=body(req),now=local(),geo=location(b.geo),who=await identify(b.dni);
    checkTicket(b.ticket,who,now);
    if(who.id)fail('Staff no requiere ubicación.',400);
    schedule('staff',now.time,now.weekday,who.cfg.trial);
    return send(200,{...now,...geo,proof:signed({kind:'gps',stamp:who.stamp,exp:Date.now()+10*60*1000,date:now.date,time:now.time})});
   }
   if(action==='register'){
    await rate(req,'register',60,300);
    const b=body(req),now=local(),who=await identify(b.dni);
    checkTicket(b.ticket,who,now);
    const {cfg,id:staffId,role,p}=who;
    if(b.role!==role)fail('Verifica nuevamente tu DNI.',403);
    let name=who.name,arrival,geo={};
    if(staffId){
     arrival=b.arrival;
     if(typeof arrival!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(arrival)||arrival>now.time)fail('Ingresa una hora válida que no sea posterior a la hora actual.');
    }else{
     const proof=verify(b.proof,'gps');
     if(!proof||proof.date!==now.date||!equal(proof.stamp,who.stamp))fail('Vuelve a verificar tu ubicación.');
     geo=location(b.geo);
     arrival=proof.time;
     if(!name)name=validName(b.name);
    }
    if(b.consent!==true)fail('Confirma el uso de datos para el registro de asistencia.');
    const shifts=schedule(role,arrival,now.weekday,cfg.trial);schedule('staff',now.time,now.weekday,cfg.trial);
    if(now.weekday==='Sun'||now.time>shifts.departure)shifts.trial=true;
    const reused=!!p?.signature;
    if(reused!==b.reuse||reused&&b.signature)fail('Confirma el uso de la firma guardada.',409);
    const signature=reused?p.signature:jpg(b.signature);
    const record={name,dni:b.dni,role,staffId,arrival,...shifts,signature,reused,...geo,date:now.date,registeredAt:new Date().toISOString()};
    if(!reused){
     if((await storedRows(now.date)).some(x=>{const r=decrypt(x);return r.dni===b.dni||staffId&&r.staffId===staffId}))fail('Ya se registró la asistencia de hoy.',409);
     await saveProfile(makeProfile(record),p);
    }
    if(useStore())await store.insert(now.date,record,encrypt,decrypt);
    else {
    const fld=hash('dni:'+b.dni),day='asistencia:day:'+now.date,staffKey='asistencia:staff:'+now.date;
    const stored=await redis('EVAL',"if redis.call('HEXISTS',KEYS[1],ARGV[1])==1 then return 0 end; if ARGV[3]~='' and redis.call('HEXISTS',KEYS[2],ARGV[3])==1 then return 0 end; redis.call('HSET',KEYS[1],ARGV[1],ARGV[2]); if ARGV[3]~='' then redis.call('HSET',KEYS[2],ARGV[3],ARGV[1]) end; return 1",2,day,staffKey,fld,encrypt(record),staffId||'');
    if(stored!==1)fail('Este DNI o integrante de Staff ya registró asistencia hoy.',409);
    }
    return send(201,{arrival,...shifts,date:now.date,reused})
   }
   if(action==='login'){
    await rate(req,'login',10,600);if(!equal(body(req).password,process.env.ADMIN_PASSWORD))fail('Contraseña incorrecta.',401);
    res.setHeader('Set-Cookie',cookie(signed({kind:'admin',version:adminVersion(),exp:Date.now()+8*3600000,nonce:crypto.randomBytes(16).toString('hex')}),28800));return send(200,{ok:true})
   }
   if(action==='logout'){res.setHeader('Set-Cookie',cookie('',0));return send(200,{ok:true})}
  }
  if(req.method==='GET'&&['records','pdf','signature'].includes(action)){
   admin(req);const date=datestring(req.query.date||local().date),items=await storedRows(date);
   const data=items.map(item=>({...decrypt(item),ref:rowRef(date,item)})).sort((a,b)=>a.arrival.localeCompare(b.arrival)||a.name.localeCompare(b.name,'es'));
   if(action==='records')return send(200,{date,records:data.map(({signature,...record})=>record)});
   if(action==='signature'){
    const item=data.find(r=>r.registeredAt===req.query.at&&r.ref===req.query.ref);
    if(!item)fail('No se encontró la firma.',404);
    return send(200,{signature:item.signature});
   }
   const {attendancePDF}=require('../lib/pdf');const pdf=await attendancePDF(data,date,process.env.RESPONSABLE,process.env.PDF_TEMPLATE_BASE64);
   res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','inline; filename="Asistencia-'+date+'.pdf"');return res.status(200).send(pdf)
  }
  fail('Acción no encontrada.',404)
 }catch(e){if(!e.status)console.error('Attendance request failed:',e.name);return send(e.status||500,{error:e.status?e.message:'No se pudo completar la operación. Intenta nuevamente.'})}
};
