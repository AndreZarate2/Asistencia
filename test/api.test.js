const {test}=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/attendance');
const {PDFDocument}=require('pdf-lib');
test('API: GPS, authentication, registration, duplicate detection, private list',async()=>{
 const realFetch=global.fetch;const realDate=global.Date;
 const fake=new realDate('2026-12-31T12:12:00Z').valueOf();
 global.Date=class extends realDate{constructor(...args){super(...(args.length?args:[fake]))}static now(){return fake}};
 Object.assign(process.env,{SITE_LAT:'0',SITE_LON:'0',PROJECT_NAME:'TEST PROJECT',STAFF_1_NAME:'PERSON ONE',STAFF_2_NAME:'PERSON TWO',STAFF_1_PIN:'12345678',STAFF_2_PIN:'23456789',UPSTASH_REDIS_REST_URL:'https://example.invalid',UPSTASH_REDIS_REST_TOKEN:'test',SESSION_SECRET:'test-'.repeat(8),ADMIN_PASSWORD:'test-password-123',PDF_TEMPLATE_BASE64:'not-needed-in-test'});
 delete process.env.BLOB_READ_WRITE_TOKEN;const storage=new Map(), indexes=new Map();
 global.fetch=async(url,options)=>{const args=JSON.parse(options.body);let v;if(args[0]==='EVAL'&&args[2]===1)v=1;else if(args[0]==='EVAL'&&args[2]===2){const [, , ,day,staffKey,field,encrypted,staff]=args;const records=storage.get(day)||new Map(),idx=indexes.get(staffKey)||new Map();if(records.has(field)||(staff&&idx.has(staff)))v=0;else{records.set(field,encrypted);storage.set(day,records);if(staff)idx.set(staff,field);indexes.set(staffKey,idx);v=1}}else if(args[0]==='HVALS')v=[...(storage.get(args[1])||new Map()).values()];else throw Error('Unexpected Redis command');return {ok:true,json:async()=>({result:v})}};
 async function request(action,method='GET',body,cookie){const headers={host:'test.local','content-type':'application/json',origin:'https://test.local','x-forwarded-for':'203.0.113.10'};if(cookie)headers.cookie=cookie;const req={method,body,headers,query:{action,date:'2026-12-31'}};const res={code:200,headers:{},setHeader(k,v){this.headers[k]=v},status(v){this.code=v;return this},json(v){this.body=v;return this},send(v){this.body=v;return this}};await handler(req,res);return res}
 try{
 assert.equal((await request('status')).body.ready,true);
 assert.equal((await request('records')).code,401);
 assert.equal((await request('check','POST',{geo:{lat:0.001,lon:0,accuracy:4}})).code,400);
 const gps={lat:0,lon:0,accuracy:8};const check=await request('check','POST',{geo:gps});
 assert.equal(check.code,200);assert.equal(check.body.time,'07:12');
 const signature='data:image/jpeg;base64,'+require('fs').readFileSync(require('path').join(__dirname,'fixtures','sample.b64'),'utf8');
 const input={role:'operario',name:'PERSONA DE PRUEBA',dni:'12345678',proof:check.body.proof,geo:gps,signature,consent:true};
 assert.equal((await request('register','POST',{...input,geo:{lat:1,lon:1,accuracy:3}})).code,400);
 const reg=await request('register','POST',input);assert.equal(reg.code,201);assert.equal(reg.body.status,'Tardanza');assert.equal(reg.body.departure,'17:00');
 assert.equal((await request('register','POST',input)).code,409);
 assert.equal(check.body.staff,undefined);
 assert.equal((await request('staff','POST',{pin:'bad'})).code,403);
 const staff=await request('staff','POST',{pin:'12345678'});
 assert.equal(staff.body.name,'PERSON ONE');
 const staffData={role:'staff',proof:staff.body.proof,dni:'23456789',signature,consent:true,arrival:'07:00'};
 assert.equal((await request('register','POST',{...input,proof:staff.body.proof})).code,400);
 assert.equal((await request('register','POST',{...staffData,proof:input.proof})).code,403);
 assert.equal((await request('register','POST',{...input,geo:undefined})).code,400);
 assert.equal((await request('register','POST',{...staffData,arrival:'09:00'})).code,400);
 const entry=await request('register','POST',staffData);
 assert.equal(entry.code,201);
 assert.equal(entry.body.date,'2026-12-31');
 assert.equal((await request('register','POST',{...staffData,dni:'23456780'})).code,409);
 const second=await request('staff','POST',{pin:'23456789'});
 assert.equal(second.body.name,'PERSON TWO');
 assert.equal((await request('register','POST',{...staffData,dni:'33445566',proof:second.body.proof,geo:gps})).code,201);
 assert.equal((await request('login','POST',{password:'incorrect'})).code,401);
 const logged=await request('login','POST',{password:'test-password-123'});assert.equal(logged.code,200);
 const cookie=logged.headers['Set-Cookie'].split(';')[0];const list=await request('records','GET',undefined,cookie);assert.equal(list.code,200);assert.equal(list.body.records.length,3);assert.equal(list.body.records[0].role,'staff');
 for(const row of list.body.records.filter(r=>r.role==='staff')){assert.ok(!('distance' in row));assert.ok(!('accuracy' in row));assert.equal(row.status,'Staff')}
 const string=JSON.stringify([...storage.values()].flatMap(x=>[...x.values()]));assert.ok(!string.includes('PERSONA DE PRUEBA'));assert.ok(!string.includes('12345678'));assert.ok(!string.includes('data:image'));
 }finally{global.fetch=realFetch;global.Date=realDate}
});
