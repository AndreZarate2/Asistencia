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
test('Borrado selectivo con dos personas y otra fecha',async()=>{
 const s=simulate(),d='2026-12-30';
 const save=(day,dni)=>s.insert(day,{dni},JSON.stringify,JSON.parse);
 await save(d,'a');await save(d,'b');await save('2026-12-31','a');
 const match=v=>JSON.parse(v).dni==='a';
 await Promise.all([s.removeEntry(d,match),save(d,'c')]);
 await assert.rejects(s.removeEntry(d,match),{status:409});
 assert.deepEqual((await s.entries(d)).map(x=>JSON.parse(x).dni).sort(),['b','c']);
 assert.equal((await s.entries('2026-12-31')).length,1);
 await save(d,'a');
});
