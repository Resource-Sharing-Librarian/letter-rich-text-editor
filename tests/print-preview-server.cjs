// Local-only browser test harness. Reference data stays outside the repository.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const native=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const inputs=JSON.parse(fs.readFileSync(process.argv[3],'utf8'));
const source=fs.readFileSync(process.argv[4],'utf8'),report=process.argv[5];
const data={source,cases:inputs.cases.map(item=>({name:item.name,xml:item.xml,reference:native.cases.find(other=>other.name===item.name).original}))};
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.xml':'application/xml','.xsl':'application/xml','.svg':'image/svg+xml'};
http.createServer((request,response)=>{
 const pathname=new URL(request.url,'http://localhost').pathname;
 if(pathname==='/preview-test-data.json'){response.writeHead(200,{'Content-Type':'application/json','Cache-Control':'no-store'});response.end(JSON.stringify(data));return;}
 if(pathname==='/preview-test-result'&&request.method==='POST'){let body='';request.on('data',chunk=>{body+=chunk;if(body.length>10000000)request.destroy();});request.on('end',()=>{try{fs.writeFileSync(report,JSON.stringify(JSON.parse(body),null,2));response.writeHead(200);response.end('Saved');}catch(error){response.writeHead(400);response.end(error.message);}});return;}
 let file;try{file=path.resolve(root,'.'+decodeURIComponent(pathname==='/'?'/tests/print-preview-fixture.html':pathname));const relative=path.relative(root,file);if(relative.startsWith('..')||path.isAbsolute(relative)||relative.split(path.sep).some(part=>part.startsWith('.')))throw new Error('Forbidden');}catch(_){response.writeHead(403);response.end('Forbidden');return;}
 fs.readFile(file,(error,content)=>{if(error){response.writeHead(404);response.end('Not found');return;}response.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});response.end(content);});
}).listen(8002,'127.0.0.1',()=>console.log('Print preview checks: http://127.0.0.1:8002/'));
