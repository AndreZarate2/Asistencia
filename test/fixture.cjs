// In-memory private gateway. No database access and no real users.
const clock=global.Date;
let instant=clock.parse('2026-12-31T12:12:00Z');
function setup(){
 global.Date=class extends clock{constructor(...args){super(...(args.length?args:[instant]))}static now(){return instant}};
 Object.assign(process.env,{SUPABASE_URL:'https://testing.supabase.co',SUPABASE_PUBLISHABLE_KEY:'testing',ASISTENCIA_DB_KEY:'test',SITE_LAT:'0',SITE_LON:'0',PROJECT_NAME:'Obra de prueba',STAFF_1_NAME:'PERSONA UNO',STAFF_2_NAME:'PERSONA DOS',STAFF_1_DNI:'01234567',STAFF_2_DNI:'23456789',SESSION_SECRET:'test-'.repeat(8),ADMIN_PASSWORD:'password-for-tests',PDF_TEMPLATE_BASE64:'not-needed-in-test',OPEN_TRIAL_DEFAULT:'false'});
 delete process.env.BLOB_READ_WRITE_TOKEN;
 const files=new Map([['system/history',{text:'[]',etag:'history'}]]);
 let seq=1;
 global.fetch=async(url,opts)=>{
  if(url!=='https://testing.supabase.co/functions/v1/obra')throw Error('Unexpected request');
  const {op,path,text,etag}=JSON.parse(opts.body),prior=files.get(path);
  if(op==='read')return Response.json(prior||{empty:true});
  if(op!=='write')throw Error('Unsupported');
  if(prior?.etag!==etag)return new Response(null,{status:409});
  files.set(path,{text,etag:String(++seq)});return Response.json({ok:true});
 };
 return files;
}
module.exports={setup,at:t=>{instant=clock.parse(t)}};
