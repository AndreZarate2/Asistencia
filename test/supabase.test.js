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
 await store.removeEntry(date,x=>x==='cifrado');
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
test('Supabase: conserva la última firma de cada persona y respeta los cambios posteriores',async()=>{
 const {seedProfiles}=require('../lib/supabase');
 const db=memory(),store=storage(db);
 const dates=['2026-12-30','2026-12-29'];
 const put=(path,data)=>db.put(path,JSON.stringify(data),{allowOverwrite:false});
 await put('system/history',dates);
 await put('days/'+dates[0]+'.bin',['a-nueva']);
 await put('days/'+dates[1]+'.bin',['a-antigua','b-unica','c-antigua']);
 const convert=item=>({key:item[0],value:item});
 await store.editProfile('c',()=>'c-manual');
 await seedProfiles(db,store,convert);
 assert.equal(await store.profile('a'),'a-nueva');
 assert.equal(await store.profile('b'),'b-unica');
 assert.equal(await store.profile('c'),'c-manual');
 await store.editProfile('a',()=>'renovar');
 await seedProfiles(db,store,()=>assert.fail('ya migrado'));
 assert.equal(await store.profile('a'),'renovar');
});
