const {test}=require('node:test'),assert=require('node:assert/strict');
const {storage}=require('../lib/blob-store');
function simulate(){
 const files=new Map();let i=0;
 return storage({
  async get(path,opts){
   assert.equal(opts.access,'private');assert.equal(opts.useCache,false);
   const rec=files.get(path);return rec?{stream:new Response(rec.text).body,statusCode:200,blob:{etag:rec.etag}}:null;
  },
  async put(path,text,opts){
   assert.equal(opts.access,'private');assert.equal(opts.addRandomSuffix,false);
   const rec=files.get(path);if(rec&&opts.allowOverwrite===false)throw Error('already exists');
   if(rec&&opts.ifMatch!==rec.etag)throw Error('Precondition failed');
   files.set(path,{text,etag:'id'+i++});
  }
 });
}
test('Concurrent updates, duplicates and Staff in private storage',async()=>{
 const s=simulate();await s.health();
 assert.equal(await s.settings(),undefined);await s.configure(()=> 'v1');
 await s.configure(old=>old+'2');assert.equal(await s.settings(),'v12');
 const save=(dni,staffId)=>s.insert('2026-01-01',{dni,staffId},JSON.stringify,JSON.parse);
 await Promise.all([save('1'),save('2'),save('3','staff1')]);
 await assert.rejects(save('4','staff1'),{status:409});
 await assert.rejects(save('2'),{status:409});
 const result=await Promise.allSettled([save('5'),save('5')]);assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await s.entries('2026-01-01')).length,4);
 assert.deepEqual(await s.entries('2026-01-02'),[]);
 await s.limit('id',1,600);await assert.rejects(s.limit('id',1,600),{status:429});
});
test('Vaciar una fecha conserva otros días, permite marcar de nuevo y detecta cambios',async()=>{
 const s=simulate(),day='2026-12-30',other='2026-12-31';
 const save=(d,dni)=>s.insert(d,{dni,staffId:dni},JSON.stringify,JSON.parse);
 await save(day,'1');await save(other,'1');
 const first=await s.entries(day);
 function match(expected){
  return current=>{if(JSON.stringify(expected)!==JSON.stringify(current))throw Object.assign(Error('changed'),{status:409})};
 }
 await save(day,'2');
 await assert.rejects(s.clearDay(day,match(first)),{status:409});
 assert.equal((await s.entries(day)).length,2);
 await s.clearDay(day,match(await s.entries(day)));
 assert.deepEqual(await s.entries(day),[]);
 assert.deepEqual(await s.entries(other),first);
 await save(day,'1');
 assert.deepEqual(await s.entries(day),first);
});
