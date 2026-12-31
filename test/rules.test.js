const {test}=require('node:test'),assert=require('node:assert/strict');
process.env.SITE_LAT='0';process.env.SITE_LON='0';
const {local,distance,location,normalize,schedule,center}=require('../lib/rules');
const CENTER=center();
test('Horario Lima, independiente de zona del dispositivo',()=>{assert.deepEqual(local(new Date('2026-12-31T12:10:00.000Z')),{date:'2026-12-31',time:'07:10',seconds:'07:10:00',weekday:'Thu'})});
test('Tolerancia inclusiva y clasificación de tardanza',()=>{assert.equal(schedule('operario','07:10','Mon').status,'Puntual');assert.equal(schedule('operario','07:11','Mon').status,'Tardanza');assert.equal(schedule('staff','08:00','Mon').status,'Staff')});
test('Horario de salida y domingos',()=>{assert.equal(schedule('operario','07:00','Fri').departure,'17:00');assert.equal(schedule('operario','07:00','Sat').departure,'13:00');assert.throws(()=>schedule('operario','13:01','Sat'));assert.throws(()=>schedule('operario','07:00','Sun'))});
test('Perímetro de 20 m y precisión',()=>{assert.equal(distance(CENTER.lat,CENTER.lon),0);assert.deepEqual(location({...CENTER,accuracy:9}),{distance:0,accuracy:9});assert.ok(location({lat:CENTER.lat+.00015,lon:CENTER.lon,accuracy:10}).distance<20);assert.throws(()=>location({lat:CENTER.lat+.0002,lon:CENTER.lon,accuracy:10}));assert.throws(()=>location({...CENTER,accuracy:25}));assert.throws(()=>location({...CENTER,accuracy:NaN}))});
test('Normalización de nombres',()=>assert.equal(normalize('  Pérez   García Ana '),'PÉREZ GARCÍA ANA'));
