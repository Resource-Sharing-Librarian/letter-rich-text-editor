const fs=require('node:fs'),http=require('node:http'),path=require('node:path');
const root=path.resolve(__dirname,'..'),data=fs.readFileSync(process.argv[2]);
http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 if(pathname==='/saved-layout-data.json'){res.setHeader('Content-Type','application/json');res.end(data);return;}
 const file=path.resolve(root,'.'+(pathname==='/'?'/tests/saved-layout-reference.html':decodeURIComponent(pathname))),relative=path.relative(root,file);
 if(relative.startsWith('..')||path.isAbsolute(relative)||relative.split(path.sep).some(p=>p.startsWith('.'))){res.writeHead(403);res.end();return;}
 fs.readFile(file,(error,body)=>{res.writeHead(error?404:200,{'Cache-Control':'no-store','Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.css')?'text/css':'text/html'});res.end(error?'Not found':body);});
}).listen(8003,'127.0.0.1',()=>console.log('Native saved-letter references: http://127.0.0.1:8003/'));
