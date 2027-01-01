// Sustituir __SERVER_DIGEST__ durante el despliegue. El repositorio nunca contiene la clave.
import { createHash, timingSafeEqual } from 'node:crypto';
import { Buffer } from 'node:buffer';
const expected=Buffer.from('__SERVER_DIGEST__','hex');
const response=(status:number,body:unknown={})=>Response.json(body,{status,headers:{'cache-control':'no-store'}});
Deno.serve(async(req:Request)=>{
 const digest=createHash('sha256').update(req.headers.get('x-obra-key')||'').digest();
 if(req.method!=='POST'||expected.length!==32||!timingSafeEqual(digest,expected))return response(403);
 try{
  const {path,op,text,etag}=await req.json();
  if(typeof path!=='string'||!['read','write'].includes(op))return response(400);
  const date=/^days\/(\d{4}-\d{2}-\d{2})\.bin$/.exec(path)?.[1];
  const profile=/^profiles\/([a-f0-9]{64})\.bin$/.exec(path)?.[1];
  const history=path==='system/history'&&op==='read';
  if(!date&&!profile&&!history&&!/^(system\/(health|settings-v1|import-v1|profiles-v1|probe)\.bin|limits\/[a-f0-9]{64}\.json)$/.test(path))return response(400);
  const table=date||history?'asistencias':profile?'perfiles_obra':'control_obra',field=date?'fecha':'clave',column=date?'registros':'contenido';
  const url=new URL('/rest/v1/'+table,Deno.env.get('SUPABASE_URL')!);
  const keys=JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS')||'{}');
  const key=keys.default||Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!key)return response(503);
  const headers:Record<string,string>={apikey:key,'content-type':'application/json'};
  if(!keys.default)headers.Authorization='Bearer '+key;
  if(history){
   url.searchParams.set('select','fecha');
   url.searchParams.set('cantidad','gt.0');
   url.searchParams.set('order','fecha.desc');
   const res=await fetch(url,{headers});
   if(!res.ok)return response(502);
   const dates=await res.json();
   if(dates.length>=1000)return response(413);
   return response(200,{text:JSON.stringify(dates.map((d:{fecha:string})=>d.fecha)),etag:'history'});
  }
  if(op==='read'){
   url.searchParams.set(field,'eq.'+(date||profile||path));url.searchParams.set('select','revision,'+column);
   const res=await fetch(url,{headers});
   if(!res.ok)return response(502);
   const [data]=await res.json();
   return response(200,data?{text:date?JSON.stringify(data.registros):data.contenido,etag:data.revision}:{empty:true});
  }
  if(typeof text!=='string'||(etag!==undefined&&!/^[\da-f-]{36}$/.test(etag)))return response(400);
  const content=date?JSON.parse(text):text;
  if(date&&(!Array.isArray(content)||content.some(x=>typeof x!=='string'||!/^[\w+/]+=*$/.test(x))))return response(400);
  const payload:Record<string,unknown>={[column]:content,revision:crypto.randomUUID(),actualizado:new Date().toISOString()};
  if(etag){url.searchParams.set(field,'eq.'+(date||profile||path));url.searchParams.set('revision','eq.'+etag)}
  else payload[field]=date||profile||path;
  headers.Prefer='return=representation';url.searchParams.set('select','revision');
  const res=await fetch(url,{method:etag?'PATCH':'POST',headers,body:JSON.stringify(payload)});
  if(res.status===409)return response(409);
  if(!res.ok)return response(502);
  return (await res.json()).length===1?response(200,{ok:true}):response(409);
 }catch{return response(500)}
});
