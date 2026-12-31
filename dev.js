const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),handler=require('./api/attendance');
const types={'.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp','.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8'};
const port=Number(process.env.PORT)||3000;
http.createServer(async(req,res)=>{
 const u=new URL(req.url,'http://localhost');
 if(u.pathname==='/api/attendance'){
  let buf='';for await(const chunk of req){buf+=chunk;if(buf.length>1e6){res.writeHead(413);return res.end('Payload too large')}}
  req.query=Object.fromEntries(u.searchParams);req.body=buf;
  res.status=n=>(res.statusCode=n,res);res.json=v=>res.end(JSON.stringify(v));res.send=v=>res.end(v);
  return handler(req,res);
 }
 const filename=u.pathname==='/'?'index.html':u.pathname.slice(1);
 if(!/^(assets\/(dm\.woff2|barlow\.woff2|icons\.svg)|obra\.webp|index\.html|admin\.html|app\.js|admin\.js|styles\.css)$/.test(filename)){res.writeHead(404);return res.end('Not found')}
 const full=path.join(__dirname,'public',filename);res.setHeader('Content-Type',types[path.extname(full)]);fs.createReadStream(full).pipe(res)
}).listen(port,()=>console.log('Vista local: http://localhost:'+port));
