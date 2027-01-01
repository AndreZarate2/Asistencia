const legacy=require('@vercel/blob');
const {storage}=require('./blob-store');
const {randomUUID}=require('node:crypto');
const enabled=()=>Boolean(process.env.SUPABASE_URL||process.env.ASISTENCIA_DB_KEY);
async function call(body){
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:apikey,ASISTENCIA_DB_KEY:key}=process.env;
 if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url)||!apikey||!key)throw Error('Supabase configuration incomplete');
 const r=await fetch(url+'/functions/v1/obra',{method:'POST',redirect:'error',cache:'no-store',
  headers:{apikey,'x-obra-key':key,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 if(r.status===409)throw Error('Precondition failed');
 if(!r.ok)throw Error('Supabase gateway HTTP '+r.status);
 const data=await r.json();
 if(body.op==='write'&&!data.ok)throw Error('Write not confirmed');
 if(body.op==='read'&&!data.empty&&(!data.etag||typeof data.text!=='string'))throw Error('Invalid read');
 return data;
}
function connector(transport=call){
 return {
  async get(path){
   const row=await transport({path,op:'read'});
   if(row.empty)return null;
   return {statusCode:200,blob:{etag:row.etag},stream:row.text};
  },
  async put(path,text,opts){
   if(!opts.ifMatch&&opts.allowOverwrite!==false)throw Error('Conditional writes only');
   return transport({path,text,op:'write',etag:opts.ifMatch});
  }
 };
}
async function check(){
 if(!enabled())return;
 const read=path=>call({op:'read',path});
 if((await read('system/health.bin')).text!=='v1')throw Error('Missing database marker');
 const path='system/probe.bin',text=randomUUID(),old=await read(path);
 await call({op:'write',path,text,etag:old.etag});
 if((await read(path)).text!==text)throw Error('Database verification failed');
 await read('system/profiles-v1.bin');
 await read('profiles/'+'0'.repeat(64)+'.bin');
 console.log('Supabase read/write verified');
}
// Only copy sealed envelopes. No names, signatures or record bodies are logged or returned.
async function importOnce(source,dest){
 const marker='system/import-v1.bin';
 if(await dest.get(marker))return;
 async function copy(path){
  const prev=await source.get(path,{access:'private',useCache:false});
  if(!prev)return;
  if(prev.statusCode!==200)throw Error('Private storage read failed');
  const raw=await new Response(prev.stream).text();
  const day=path.startsWith('days/');
  const text=day?JSON.stringify(JSON.parse(raw)):raw;
  try{await dest.put(path,text,{allowOverwrite:false})}
  catch(e){if(!/precondition failed/i.test(e.message))throw e}
  const saved=await dest.get(path);
  if(!saved||await new Response(saved.stream).text()!==text){
   if(await dest.get(marker))return;
   throw Error('Import conflict');
  }
 }
 await copy('system/settings-v1.bin');
 let cursor;
 do{
  const page=await source.list({prefix:'days/',cursor,limit:100});
  for(const f of page.blobs){
   if(/^days\/\d{4}-\d{2}-\d{2}\.bin$/.test(f.pathname))await copy(f.pathname);
  }
  cursor=page.hasMore?page.cursor:undefined;
 }while(cursor);
 try{await dest.put(marker,'v1',{allowOverwrite:false})}
 catch(e){if(!/precondition failed/i.test(e.message)||!await dest.get(marker))throw e}
}
async function seedProfiles(dest,store,convert){
 const marker='system/profiles-v1.bin';
 if(await dest.get(marker))return;
 const list=await dest.get('system/history');
 if(!list)throw Error('Missing profile source');
 const dates=JSON.parse(await new Response(list.stream).text());
 for(const date of dates){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Invalid date');
  const rows=await store.entries(date);
  for(const item of rows.reverse()){
   const result=convert(item);
   if(result)await store.editProfile(result.key,existing=>existing?undefined:result.value);
  }
 }
 try{await dest.put(marker,'v1',{allowOverwrite:false})}
 catch(e){if(!/precondition failed/i.test(e.message)||!await dest.get(marker))throw e}
}
function database(){
 const dest=connector(),store=storage(dest);let pending;
 async function initialize(convert){
  if(!pending)pending=(async()=>{
   if(process.env.BLOB_READ_WRITE_TOKEN)await importOnce(legacy,dest);
   await seedProfiles(dest,store,convert);
  })().catch(e=>{pending=null;throw e});
  await pending;
 }
 return {...store,initialize};
}
module.exports={enabled,check,database,connector,importOnce,seedProfiles};
if(require.main===module)check().catch(e=>{console.error(e.message);process.exitCode=1});
