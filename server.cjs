const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = __dirname;
const port = Number(process.env.PORT || 8001);
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.xml':'application/xml','.xsl':'application/xml','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.json':'application/json'};
http.createServer((request,response) => {
  let file;
  try {
    const pathname = decodeURIComponent(new URL(request.url,'http://localhost').pathname);
    file = path.resolve(root,'.' + (pathname === '/' ? '/index.html' : pathname));
    const relative = path.relative(root,file);
    if (relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep).some(part=>part.startsWith('.'))) {
      response.writeHead(403); response.end('Forbidden'); return;
    }
  } catch (_) {response.writeHead(400); response.end('Invalid URL'); return;}
  fs.readFile(file,(error,content) => {
    if (error) {response.writeHead(404,{'Cache-Control':'no-store'}); response.end('Not found'); return;}
    response.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream','Cache-Control':'no-store'});
    response.end(content);
  });
}).listen(port,'127.0.0.1',()=>console.log(`Letter Rich Text Editor: http://localhost:${port}/`));
