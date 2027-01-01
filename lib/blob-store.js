const {fail}=require('./rules');
const sdk=require('@vercel/blob');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function storage(io=sdk){
 async function read(path){
  const file=await io.get(path,{access:'private',useCache:false});
  if(!file)return null;
  if(file.statusCode!==200||!file.blob?.etag)throw Error('Lectura incompleta');
  return {text:await new Response(file.stream).text(),etag:file.blob.etag};
 }
 // Repeat the edit from the latest revision when several phones submit together.
 async function change(path,edit){
  for(let attempt=0;attempt<10;attempt++){
   const current=await read(path);
   const value=edit(current?.text);
   if(value===undefined)return;
   try{
    await io.put(path,value,{access:'private',addRandomSuffix:false,
     contentType:'application/octet-stream',...(current?{ifMatch:current.etag}:{allowOverwrite:false})});
    return;
   }catch(e){
    if(!(e instanceof sdk.BlobPreconditionFailedError)&&!/already exists|already_exists|precondition failed/i.test(e.message))throw e;
    await delay(25+Math.random()*Math.min(700,60*(attempt+1)));
   }
  }
  fail('Hay varias marcaciones simultáneas. Reintenta en unos segundos.',503);
 }
 async function entries(date){
  const data=await read('days/'+date+'.bin');
  return data?JSON.parse(data.text):[];
 }
 async function removeEntry(date,match){
  await change('days/'+date+'.bin',text=>{
   const rows=text?JSON.parse(text):[];
   const index=rows.findIndex(match);
   if(index<0)fail('La asistencia ya no existe o cambió. Actualiza el panel.',409);
   rows.splice(index,1);
   return JSON.stringify(rows);
  });
 }
 const pathOf=key=>'profiles/'+key+'.bin';
 async function profile(key){return (await read(pathOf(key)))?.text}
 async function editProfile(key,edit){await change(pathOf(key),edit)}
 async function insert(date,record,encrypt,decrypt){
  await change('days/'+date+'.bin',text=>{
   const prior=text?JSON.parse(text):[];
   if(prior.some(row=>{const item=decrypt(row);return item.dni===record.dni||(record.staffId&&record.staffId===item.staffId)}))
    fail('Este DNI o integrante de Staff ya registró asistencia hoy.',409);
   return JSON.stringify([...prior,encrypt(record)]);
  });
 }
 async function limit(key,max,seconds){
  await change('limits/'+key+'.json',text=>{
   const now=Date.now(),old=text?JSON.parse(text):null;
   const bucket=old&&old.expires>now?old:{n:0,expires:now+seconds*1000};
   if(++bucket.n>max)fail('Demasiados intentos. Espera unos minutos y vuelve a intentar.',429);
   return JSON.stringify(bucket);
  });
 }
 let checked;
 async function health(){
  // Test only a fixed marker. Never write test attendance to the live store.
  if(!checked)checked=(async()=>{
   const path='system/health.bin';
   await change(path,old=>old==='v1'?undefined:'v1');
   if((await read(path))?.text!=='v1')throw Error('Almacenamiento no disponible');
  })().catch(e=>{checked=null;throw e});
  return checked;
 }
 const file='system/settings-v1.bin';
 async function settings(){return (await read(file))?.text}
 async function configure(edit){await change(file,edit)}
 return {insert,entries,removeEntry,profile,editProfile,limit,health,settings,configure};
}
module.exports={storage};
