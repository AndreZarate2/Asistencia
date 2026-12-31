function center(){return {lat:Number(process.env.SITE_LAT),lon:Number(process.env.SITE_LON)}}
function staff(){return {staff1:process.env.STAFF_1_NAME,staff2:process.env.STAFF_2_NAME}}
const TZ='America/Lima';
function local(date=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(date).map(({type,value})=>[type,value]));
 return {date:p.year+'-'+p.month+'-'+p.day,time:p.hour+':'+p.minute,seconds:p.hour+':'+p.minute+':'+p.second,weekday:p.weekday};
}
function distance(lat,lon){
 const CENTER=center();const rad=Math.PI/180,x=(lat-CENTER.lat)*rad,y=(lon-CENTER.lon)*rad;
 const a=Math.sin(x/2)**2+Math.cos(CENTER.lat*rad)*Math.cos(lat*rad)*Math.sin(y/2)**2;
 return 6371000*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
}
function fail(message,status=400){const err=new Error(message);err.status=status;throw err}
function location(g){
 if(!g||![g.lat,g.lon,g.accuracy].every(x=>typeof x==='number'&&Number.isFinite(x))||Math.abs(g.lat)>90||Math.abs(g.lon)>180||g.accuracy<=0)fail('No se recibió una ubicación válida.');
 const d=distance(g.lat,g.lon);
 if(g.accuracy>20)fail('El GPS tiene poca precisión. Activa la ubicación precisa y acércate a un espacio abierto.');
 if(d>20)fail('Estás fuera del perímetro de 20 metros de la obra.');
 return {distance:Math.round(d*10)/10,accuracy:Math.round(g.accuracy*10)/10};
}
function normalize(name){return String(name||'').trim().replace(/\s+/g,' ').toLocaleUpperCase('es-PE')}
function schedule(role,arrival,weekday,trial=false){
 if(!trial&&weekday==='Sun')fail('No hay jornada programada los domingos.');
 const departure=weekday==='Sun'?'--':weekday==='Sat'?'13:00':'17:00';
 if(!trial&&arrival>departure)fail('La jornada del día ya terminó.');
 return {departure,status:role==='staff'?'Staff':arrival>'07:10'?'Tardanza':'Puntual'};
}
module.exports={center,staff,TZ,local,distance,location,normalize,schedule,fail};
