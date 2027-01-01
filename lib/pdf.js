const {PDFDocument,StandardFonts,rgb}=require('pdf-lib');
const ink=rgb(.07,.17,.25);
function clean(s){return String(s||'').replace(/[^\x20-\x7E\xA0-\xFF]/g,'?')}
function drawFit(page,font,text,x,y,width,size=8,align='left'){
 text=clean(text);while(font.widthOfTextAtSize(text,size)>width&&size>4.5)size-=.25;
 if(font.widthOfTextAtSize(text,size)>width){while(text.length&&font.widthOfTextAtSize(text+'…',size)>width)text=text.slice(0,-1);text+='…'}
 let start=x;if(align==='center')start=x+(width-font.widthOfTextAtSize(text,size))/2;
 page.drawText(text,{x:start,y,size,font,color:ink})
}
async function attendancePDF(rows,date,responsable,template){
 const output=await PDFDocument.create(), original=await PDFDocument.load(Buffer.from(template,'base64'));
 const font=await output.embedFont(StandardFonts.Helvetica);
 const bold=await output.embedFont(StandardFonts.HelveticaBold);
 if(rows.some(row=>row.date&&row.date!==date))throw Error('La fecha de la asistencia no corresponde al reporte.');
 const dateLabel=date.split('-').reverse().join('/');
 const scale=841.92/1450, height=595.32;
 const xx=p=>p*scale, yy=p=>height-p*scale;
 const pages=Math.max(1,Math.ceil(rows.length/13));
 for(let n=0;n<pages;n++){
  // Fresh copy per sheet, preserving the supplied logo, headings, borders and footer.
  const [p]=await output.copyPages(original,[0]);output.addPage(p);
  drawFit(p,bold,dateLabel,xx(1234),yy(278),xx(179),10,'center');
  if(responsable){
   p.drawRectangle({x:xx(229),y:yy(288),width:xx(807),height:xx(32),color:rgb(1,1,1)});
   drawFit(p,font,responsable,xx(232),yy(279),xx(790),9)
  }
  for(let i=0;i<13;i++){
   const record=rows[n*13+i];
   const top=368+i*(489/13), bot=top+489/13, mid=(top+bot)/2;
   if(n>0){p.drawRectangle({x:xx(65),y:yy(bot-2),width:xx(130),height:xx(bot-top-4),color:i%2?rgb(.95,.96,.97):rgb(1,1,1)});drawFit(p,font,n*13+i+1,xx(65),yy(mid+3),xx(130),8,'center')}
   if(!record)continue;
   drawFit(p,font,(record.trial?'[PRUEBA] ':'')+record.name,xx(234),yy(mid+3),xx(406),8);
   drawFit(p,font,record.dni,xx(654),yy(mid+3),xx(148),8,'center');
   drawFit(p,font,record.arrival,xx(1045),yy(mid+3),xx(178),8.5,'center');
   drawFit(p,font,record.departure,xx(1235),yy(mid+3),xx(177),8.5,'center');
   if(record.signature){const sig=await output.embedJpg(Uint8Array.from(Buffer.from(record.signature.split(',')[1],'base64')));const maxW=xx(record.reused?145:208),maxH=xx(bot-top-4);const sc=Math.min(maxW/sig.width,maxH/sig.height);p.drawImage(sig,{x:xx(record.reused?892:923)-sig.width*sc/2,y:yy(mid)-sig.height*sc/2,width:sig.width*sc,height:sig.height*sc});if(record.reused)drawFit(p,font,'Guardada',xx(968),yy(mid+3),xx(63),6,'center')}
  }
  const late=rows.slice(n*13,n*13+13).filter(r=>r.status==='Tardanza').length;
  // Additional context remains separate from the official table and avoids implying actual exit.
  drawFit(p,font,'Tardanzas en esta hoja: '+late+' | Hora de salida programada (no verificada).',xx(33),yy(934),xx(860),8);
  drawFit(p,font,'Hoja '+(n+1)+' / '+pages,xx(1230),yy(934),xx(180),8,'center');
 }
 return Buffer.from(await output.save());
}
module.exports={attendancePDF};
