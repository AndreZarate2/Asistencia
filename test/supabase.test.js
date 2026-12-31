const {test}=require('node:test'),assert=require('node:assert/strict');
const {connector,importOnce}=require('../lib/supabase');
const {storage}=require('../lib/blob-store');
function memory(){
 const db=new Map();let n=0;
 return connector(async({op,path,text,etag})=>{
  const old=db.get(path);
  if(op==='read')return old||{empty:true};
  if(old?.etag!==etag)throw Error('Precondition failed');
  db.set(path,{text,etag:String(++n)});
  return {ok:true};
 });
}
test('Supabase: importa una sola vez, conserva los ajustes y no restaura días eliminados',async()=>{
 const from=memory(),to=memory();
 const date='2026-12-31',path='days/'+date+'.bin';
 await from.put(path,'["cifrado"]',{allowOverwrite:false});
 await from.put('system/settings-v1.bin','ajustes',{allowOverwrite:false});
 from.list=async()=>({blobs:[{pathname:path}],hasMore:false});
 await Promise.all([importOnce(from,to),importOnce(from,to)]);
 const store=storage(to);
 assert.deepEqual(await store.entries(date),['cifrado']);
 assert.equal(await store.settings(),'ajustes');
 await store.clearDay(date,all=>assert.equal(all.length,1));
 await importOnce(from,to);
 assert.deepEqual(await store.entries(date),[]);
 assert.deepEqual(await storage(from).entries(date),['cifrado']);
 await Promise.all(['a','b'].map(dni=>store.insert(date,{dni},JSON.stringify,JSON.parse)));
 assert.equal((await store.entries(date)).length,2);
});
test('Supabase: no reemplaza datos distintos durante una importación incompleta',async()=>{
 const from=memory(),to=memory();
 for(const [io,value] of [[from,'old'],[to,'new']])await io.put('system/settings-v1.bin',value,{allowOverwrite:false});
 await assert.rejects(importOnce(from,to),/conflict/);
 assert.equal(await storage(to).settings(),'new');
 assert.equal(await to.get('system/import-v1.bin'),null);
});
