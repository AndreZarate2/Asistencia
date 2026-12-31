const crypto=require('node:crypto');
const {local,location,normalize,schedule,staff,center,fail}=require('../lib/rules');
const redisUrl=()=>process.env.UPSTASH_REDIS_REST_URL||process.env.KV_REST_API_URL;
const TOKEN=()=>process.env.UPSTASH_REDIS_REST_TOKEN||process.env.KV_REST_API_TOKEN;
const SECRET=()=>process.env.SESSION_SECRET;
const supabase=require('../lib/supabase');
const store=supabase.enabled()?supabase.database():require('../lib/blob-store').storage();
const useStore=()=>supabase.enabled()||Boolean(process.env.BLOB_READ_WRITE_TOKEN);
const configured=()=>Boolean((useStore()||(redisUrl()&&TOKEN()))&&SECRET()?.length>=32&&process.env.ADMIN_PASSWORD?.length>=12&&process.env.STAFF_1_PIN?.length>=6&&process.env.STAFF_2_PIN?.length>=6&&process.env.STAFF_1_NAME&&process.env.STAFF_2_NAME&&process.env.SITE_LAT&&process.env.SITE_LON&&Number.isFinite(center().lat)&&Math.abs(center().lat)<=90&&Number.isFinite(center().lon)&&Math.abs(center().lon)<=180&&process.env.PROJECT_NAME&&process.env.PDF_TEMPLATE_BASE64);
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
  if(scope==='login'||scope==='staff-pin')return store.limit(hash(k),limit,seconds);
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
function dayVersion(date,items){
 return hash('clear-day:'+date+':'+JSON.stringify([...items].sort()));
}
async function clearDay(b){
 const date=datestring(b.date);
 if(b.confirm!==true||!Number.isSafeInteger(b.count)||b.count<1||typeof b.version!=='string')fail('Confirma la fecha y el total de asistencias.');
 const conflict=()=>fail('La lista cambió. Revisa las asistencias actualizadas antes de volver a confirmar.',409);
 function check(items){
  if(items.length!==b.count||!equal(dayVersion(date,items),b.version))conflict();
 }
 if(useStore())await store.clearDay(date,check);
 else{
  const items=await storedRows(date);
  check(items);
  // Check each encrypted value and clear both indexes in a single Redis transaction.
  const script=`local items=redis.call('HVALS',KEYS[1])
   if #items~=#ARGV then return 0 end
   table.sort(items)
   for i,v in ipairs(items) do if v~=ARGV[i] then return 0 end end
   redis.call('DEL',KEYS[1],KEYS[2])
   return 1`;
  if(await redis('EVAL',script,2,'asistencia:day:'+date,'asistencia:staff:'+date,...items.sort())!==1)conflict();
 }
 return {date,deleted:b.count};
}
module.exports=async function handler(req,res){
 res.setHeader('Cache-Control','no-store');res.setHeader('Content-Type','application/json; charset=utf-8');
 const send=(status,v)=>res.status(status).json(v);
 const action=String(req.query?.action||'status');
 try{
  if(configured()&&supabase.enabled())await store.initialize();
  if(action==='status'&&req.method==='GET'){
   if(configured()&&useStore())await store.health();
   return send(200,{ready:configured(),...(configured()?publicSettings(await settings()):{}),project:process.env.PROJECT_NAME||'Control de obra',...local()});
  }
  if(!configured())fail('La aplicación todavía necesita una base de datos privada y credenciales de administración. No se guardó ningún registro.',503);
  if(action==='settings'&&req.method==='GET'){admin(req);return send(200,privateSettings(await settings()))}
  if(req.method==='POST'){
   if(!String(req.headers['content-type']||'').toLowerCase().startsWith('application/json'))fail('Se requiere JSON.',415);
   const origin=req.headers.origin,host=req.headers.host;if(origin&&new URL(origin).host!==host&&new URL(origin).host!==req.headers['x-forwarded-host'])fail('Origen no permitido.',403);
   if(action==='clearDay'){admin(req);return send(200,await clearDay(body(req)))}
   if(action==='settings'){admin(req);return send(200,await configure(body(req)))}
   if(action==='check'){
    await rate(req,'check',60,300);const geo=location(body(req).geo),now=local();schedule('staff',now.time,now.weekday,(await settings()).trial);return send(200,{...now,...geo,proof:signed({kind:'gps',exp:Date.now()+10*60*1000,date:now.date,time:now.time})})
   }
   if(action==='staff'){
    const b=body(req);
    await rate(req,'staff-pin',15,600);
    const cfg=await settings();
    if(typeof b.pin!=='string'||!/^\d{8}$/.test(b.pin))fail('Ingresa 8 dígitos.',403);
    const value=staffCode(b.pin);
    const match=(i,legacy)=>cfg.ids[i]?equal(value,cfg.ids[i]):equal(b.pin,legacy);
    const first=match(0,process.env.STAFF_1_PIN),second=match(1,process.env.STAFF_2_PIN);
    if(first===second)fail('Revisa tu DNI o PIN de Staff y vuelve a intentarlo.',403);
    const bound=cfg.ids[first?0:1];
    if(b.dni!==undefined&&(!/^\d{8}$/.test(b.dni)||typeof b.dni!=='string'||(bound?!equal(bound,staffCode(b.dni)):cfg.ids.includes(staffCode(b.dni))||b.useDni)))fail('Revisa tu DNI o PIN de Staff y vuelve a intentarlo.',403);
    const id=first?'staff1':'staff2',now=local();
    const proof=signed({kind:'staff',id,revision:cfg.revision,date:now.date,exp:Date.now()+10*60*1000});
    return send(200,{proof,name:normalize(staff()[id]),date:now.date,time:now.time});
   }
   if(action==='register'){
    await rate(req,'register',60,300);
    const b=body(req),now=local(),role=b.role,STAFF=staff();
    if(!['operario','staff'].includes(role))fail('Selecciona un tipo de personal.');
    if(typeof b.dni!=='string'||!/^\d{8}$/.test(b.dni))fail('Ingresa un DNI de 8 dígitos.');
    const cfg=await settings();
    let name,arrival,staffId=null,geo={};
    if(role==='staff'){
     const session=verify(b.proof,'staff');
     if(!session||session.revision!==cfg.revision||session.date!==now.date||!Object.hasOwn(STAFF,session.id))fail('Vuelve a ingresar tu PIN de Staff.',403);
     staffId=session.id;
     const bound=cfg.ids[staffId==='staff1'?0:1];
     if(bound?!equal(staffCode(b.dni),bound):cfg.ids.includes(staffCode(b.dni)))fail('Confirma tu DNI de Staff.',403);
     name=normalize(STAFF[staffId]);arrival=b.arrival;
     if(typeof arrival!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(arrival)||arrival>now.time)fail('Ingresa una hora válida que no sea posterior a la hora actual.');
    }else{
     const proof=verify(b.proof,'gps');
     if(!proof||proof.date!==now.date)fail('Vuelve a verificar tu ubicación.');
     geo=location(b.geo);
     arrival=proof.time;
     name=normalize(b.name);if(name.length<5||name.length>100||name.split(' ').length<2||!/^\p{L}[\p{L}\p{M} .'’-]*$/u.test(name))fail('Ingresa tus apellidos y nombres completos.');
     if(cfg.ids?.includes(staffCode(b.dni))||Object.values(STAFF).map(normalize).includes(name))fail('Selecciona Staff para este nombre.');
    }
    if(b.consent!==true)fail('Confirma el uso de datos para el registro de asistencia.');
    const shifts=schedule(role,arrival,now.weekday,cfg.trial);schedule('staff',now.time,now.weekday,cfg.trial);
    if(now.weekday==='Sun'||now.time>shifts.departure)shifts.trial=true;
    const signature=jpg(b.signature);
    const record={name,dni:b.dni,role,staffId,arrival,...shifts,signature,...geo,date:now.date,registeredAt:new Date().toISOString()};
    if(useStore())await store.insert(now.date,record,encrypt,decrypt);
    else {
    const fld=hash('dni:'+b.dni),day='asistencia:day:'+now.date,staffKey='asistencia:staff:'+now.date;
    const stored=await redis('EVAL',"if redis.call('HEXISTS',KEYS[1],ARGV[1])==1 then return 0 end; if ARGV[3]~='' and redis.call('HEXISTS',KEYS[2],ARGV[3])==1 then return 0 end; redis.call('HSET',KEYS[1],ARGV[1],ARGV[2]); if ARGV[3]~='' then redis.call('HSET',KEYS[2],ARGV[3],ARGV[1]) end; return 1",2,day,staffKey,fld,encrypt(record),staffId||'');
    if(stored!==1)fail('Este DNI o integrante de Staff ya registró asistencia hoy.',409);
    }
    return send(201,{name,arrival,...shifts,date:now.date})
   }
   if(action==='login'){
    await rate(req,'login',10,600);if(!equal(body(req).password,process.env.ADMIN_PASSWORD))fail('Contraseña incorrecta.',401);
    res.setHeader('Set-Cookie',cookie(signed({kind:'admin',version:adminVersion(),exp:Date.now()+8*3600000,nonce:crypto.randomBytes(16).toString('hex')}),28800));return send(200,{ok:true})
   }
   if(action==='logout'){res.setHeader('Set-Cookie',cookie('',0));return send(200,{ok:true})}
  }
  if(req.method==='GET'&&['records','pdf','signature'].includes(action)){
   admin(req);const date=datestring(req.query.date||local().date),items=await storedRows(date);
   const data=items.map(decrypt).sort((a,b)=>a.arrival.localeCompare(b.arrival)||a.name.localeCompare(b.name,'es'));
   if(action==='records')return send(200,{date,version:dayVersion(date,items),records:data.map(({signature,...record})=>({...record,ref:hash(record.dni)}))});
   if(action==='signature'){
    const item=data.find(r=>r.registeredAt===req.query.at&&hash(r.dni)===req.query.ref);
    if(!item)fail('No se encontró la firma.',404);
    return send(200,{signature:item.signature});
   }
   const {attendancePDF}=require('../lib/pdf');const pdf=await attendancePDF(data,date,process.env.RESPONSABLE,process.env.PDF_TEMPLATE_BASE64);
   res.setHeader('Content-Type','application/pdf');res.setHeader('Content-Disposition','inline; filename="Asistencia-'+date+'.pdf"');return res.status(200).send(pdf)
  }
  fail('Acción no encontrada.',404)
 }catch(e){if(!e.status)console.error('Attendance request failed:',e.name);return send(e.status||500,{error:e.status?e.message:'No se pudo completar la operación. Intenta nuevamente.'})}
};
