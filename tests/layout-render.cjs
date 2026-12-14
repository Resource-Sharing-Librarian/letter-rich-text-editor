// Installed Chrome only. No package downloads. Compares native XSLT output
// under identical resource placeholders, viewport sizes, fonts, and media.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const input=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const out=process.argv[3];if(!out)throw new Error('Provide an output directory.');fs.mkdirSync(out,{recursive:true});
const profile=fs.mkdtempSync(path.join(os.tmpdir(),'letter-layout-chrome-'));
const browser=spawn(process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));let socket;
const hash=buffer=>crypto.createHash('sha256').update(buffer).digest('hex');
const focus=new Set(['hold/full','physical/USPS','digital/article','digital/book']);
const rows=[];
(async()=>{
 let port;for(let i=0;i<100;i++){try{port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];break;}catch(_){await delay(100);}}
 if(!port)throw new Error('Chrome did not start');
 const pages=await(await fetch('http://127.0.0.1:'+port+'/json/list')).json();socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
 let id=0;const pending=new Map();socket.addEventListener('message',event=>{const message=JSON.parse(event.data),request=pending.get(message.id);if(request){pending.delete(message.id);clearTimeout(request.timeout);message.error?request.reject(new Error(JSON.stringify(message.error))):request.resolve(message.result);}});
 const send=(method,params={})=>new Promise((resolve,reject)=>{const requestId=++id,timeout=setTimeout(()=>{pending.delete(requestId);reject(new Error(method+' timed out'));},30000);pending.set(requestId,{resolve,reject,timeout});socket.send(JSON.stringify({id:requestId,method,params}));});
 const evaluate=async expression=>{const result=await send('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;};
 await send('Page.enable');await send('Emulation.setAutoDarkModeOverride',{enabled:false});await send('Emulation.setDefaultBackgroundColorOverride',{color:{r:255,g:255,b:255,a:1}});await send('Network.enable');await send('Network.setBlockedURLs',{urls:['http://*','https://*','cid:*','file:*']});
 const {frameTree}=await send('Page.getFrameTree');const frameId=frameTree.frame.id;
 async function render(html,mode,filename){
  const width=mode==='print'?749:816;await send('Emulation.setDeviceMetricsOverride',{width,height:1056,deviceScaleFactor:1,mobile:false});await send('Emulation.setEmulatedMedia',{media:mode,features:[{name:'prefers-color-scheme',value:'light'}]});
  const csp='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src data:; style-src \'unsafe-inline\'; font-src data:">';
  const secured=/<head\b/i.test(html)?html.replace(/(<head[^>]*>)/i,'$1'+csp):'<!doctype html><html><head>'+csp+'</head><body>'+html+'</body></html>';
  await send('Page.setDocumentContent',{frameId,html:secured});
  const metrics=await evaluate(`(async()=>{
   if(getComputedStyle(document.documentElement).backgroundColor==='rgba(0, 0, 0, 0)')document.documentElement.style.backgroundColor='white';
   for(const img of document.images){const src=(img.getAttribute('src')||'').trim();img.dataset.layoutSource=src;const barcode=/barcode|externalId|group_qualifier|resource_sharing_request_id/i.test(src);const w=barcode?660:350,h=barcode?90:130;const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#e1e5e8"/><text x="10" y="30" font-family="Arial" font-size="18">'+(barcode?'Barcode image':'Library image')+'</text></svg>';img.src='data:image/svg+xml;base64,'+btoa(svg);}
   await Promise.all(Array.from(document.images).map(img=>img.decode().catch(()=>{})));await document.fonts.ready;await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const properties=['display','fontFamily','fontSize','fontWeight','fontStyle','lineHeight','color','backgroundColor','textAlign','verticalAlign','textDecorationLine','whiteSpace','paddingTop','paddingRight','paddingBottom','paddingLeft','marginTop','marginRight','marginBottom','marginLeft','borderTopWidth','borderRightWidth','borderBottomWidth','borderLeftWidth','borderTopStyle','borderTopColor','borderCollapse','borderSpacing','boxSizing','width','height','minHeight','maxWidth','breakBefore','breakAfter','breakInside'];
   const rect=element=>{const r=element.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(n=>Math.round(n*64)/64);};
   const elements=Array.from(document.querySelectorAll('body,body *')).filter(node=>node.getClientRects().length && !['STYLE','SCRIPT'].includes(node.tagName) && getComputedStyle(node).visibility!=='hidden').map(node=>{const css=getComputedStyle(node);return {tag:node.tagName,label:(node.className||'').toString().slice(0,80),text:node.children.length?'':node.textContent.trim().slice(0,80),rect:rect(node),style:Object.fromEntries(properties.map(key=>[key,css[key]])),...(node.tagName==='IMG'?{image:node.dataset.layoutSource,alt:node.alt}:{})};});
   return {width:document.documentElement.scrollWidth,height:document.documentElement.scrollHeight,elements,css:Array.from(document.styleSheets).map(sheet=>Array.from(sheet.cssRules).map(rule=>rule.cssText).join('\\n'))};
  })()`);
  const height=Math.min(14000,Math.max(1056,metrics.height));
  const shot=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true,clip:{x:0,y:0,width,height,scale:1}});const png=Buffer.from(shot.data,'base64');if(filename)fs.writeFileSync(path.join(out,filename+'.png'),png);
  let pdf=null;if(mode==='print'&&filename){const result=await send('Page.printToPDF',{printBackground:true,preferCSSPageSize:true,generateTaggedPDF:false});const bytes=Buffer.from(result.data,'base64');fs.writeFileSync(path.join(out,filename+'.pdf'),bytes);const text=bytes.toString('latin1');pdf={pages:(text.match(/\/Type\s*\/Page\b/g)||[]).length,mediaBoxes:Array.from(new Set(text.match(/\/MediaBox\s*\[[^\]]+\]/g)||[]))};}
  return {metrics,pixelHash:hash(png),file:filename?filename+'.png':null,pdf};
 }
 function difference(left,right){
  const result=[];if(left.elements.length!==right.elements.length)result.push({kind:'elementCount',original:left.elements.length,generated:right.elements.length});
  for(let i=0;i<Math.min(left.elements.length,right.elements.length);i++){
   const a=left.elements[i],b=right.elements[i];const changes={};
   if(a.rect.some((n,j)=>Math.abs(n-b.rect[j])>.25))changes.rect={original:a.rect,generated:b.rect};
   const styles={};for(const [key,value] of Object.entries(a.style))if(value!==b.style[key])styles[key]={original:value,generated:b.style[key]};if(Object.keys(styles).length)changes.style=styles;
   if(a.image!==b.image)changes.image={original:a.image,generated:b.image};
   if(Object.keys(changes).length){result.push({element:i,originalTag:a.tag,generatedTag:b.tag,label:a.label,text:a.text,...changes});if(result.length===4)break;}
  }return result;
 }
 for(const [index,item] of input.cases.entries()){
  for(const mode of ['screen','print']){
   const prefix=item.name.replace(/[^a-z0-9_-]/gi,'_')+'-'+mode,keep=focus.has(item.name);
   const original=await render(item.original,mode,keep?prefix+'-original':null);
   const generated=await render(item.generated,mode,keep?prefix+'-generated':null);
   const diffs=difference(original.metrics,generated.metrics);
   const row={name:item.name,media:mode,exportPixelsMatch:original.pixelHash===generated.pixelHash,exportGeometryMatch:!diffs.some(diff=>diff.rect||diff.kind==='elementCount'),exportFormattingMatch:!diffs.some(diff=>diff.style),printCssMatch:JSON.stringify(original.metrics.css)===JSON.stringify(generated.metrics.css),differences:diffs,files:keep?{original:original.file,generated:generated.file}:null,pdf:keep&&mode==='print'?{original:original.pdf,generated:generated.pdf}:null,untouchedHtmlMatch:item.original===item.untouched};
   if(keep){const fallback=await render(item.fallback,mode,prefix+'-online-preview');row.previewPixelsMatch=original.pixelHash===fallback.pixelHash;row.previewDifferences=difference(original.metrics,fallback.metrics);row.files.preview=fallback.file;}
   rows.push(row);
  }
  if((index+1)%10===0)console.log(JSON.stringify({completed:index+1,total:input.cases.length}));
 }
 const summary={cases:input.cases.length,mediaComparisons:rows.length,untouchedHtmlMatches:input.cases.filter(item=>item.original===item.untouched).length,untouchedEquivalentAfterLineEndingNormalization:input.cases.filter(item=>item.original.replace(/&#xD;/g,'')===item.untouched.replace(/&#xD;/g,'')).length,exportPixelMatches:rows.filter(row=>row.exportPixelsMatch).length,exportGeometryMatches:rows.filter(row=>row.exportGeometryMatch).length,exportFormattingMatches:rows.filter(row=>row.exportFormattingMatch).length,printCssMatches:rows.filter(row=>row.printCssMatch).length,fallbackComparisons:rows.filter(row=>row.previewPixelsMatch!==undefined).length,fallbackPixelMatches:rows.filter(row=>row.previewPixelsMatch).length};
 const notes=['Original and generated XSL were transformed using Windows native XSLT.','Alma shared includes were replaced by the editor’s common preview templates on both sides.','CID barcode assets and remote image files were replaced by identical deterministic SVG placeholders.','Screen viewport: 816 px. Print-media viewport: 749 px, approximating Letter paper less the supplied margins.','Print PDFs use the original @page rules. Pixel checks cover browser rendering, not a physical printer. Transparent document backgrounds are displayed on white paper.','The third column shows the fallback renderer in isolation, without the app’s surrounding preview UI; it is not a screenshot of that UI.','The edited export contains deliberately touched values/images and a label edit whose marker is removed before comparing.'];
 fs.writeFileSync(path.join(out,'report.json'),JSON.stringify({summary,notes,rows},null,2));
 const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/"/g,'&quot;');
 fs.writeFileSync(path.join(out,'report.html'),'<!doctype html><meta charset="utf-8"><title>Letter layout comparison</title><style>body{font:16px Arial;margin:24px;color:#123}section{margin:30px 0;border-top:2px solid #abc}.images{display:flex;gap:12px;align-items:flex-start}.images figure{margin:0;flex:1;min-width:0}.images img{width:100%;border:1px solid #ccd}pre{white-space:pre-wrap}li{margin:6px}</style><h1>Original XSL and generated letter</h1><pre>'+escape(JSON.stringify(summary,null,2))+'</pre><ul>'+notes.map(note=>'<li>'+escape(note)+'</li>').join('')+'</ul>'+rows.filter(row=>row.files).map(row=>'<section><h2>'+escape(row.name)+' — '+row.media+'</h2><p>Export pixels: '+(row.exportPixelsMatch?'match':'differ')+'; isolated fallback rendering: '+(row.previewPixelsMatch?'match':'differs')+'</p><div class="images">'+Object.entries(row.files).map(([label,file])=>'<figure><figcaption>'+escape(label==='preview'?'Isolated fallback renderer':label)+'</figcaption><a href="'+file+'"><img src="'+file+'"></a></figure>').join('')+'</div><pre>'+escape(JSON.stringify({export:row.differences,fallback:row.previewDifferences,pdf:row.pdf},null,2))+'</pre></section>').join(''));
 console.log(JSON.stringify({summary,report:path.join(out,'report.html'),exportFailures:rows.filter(row=>!row.exportPixelsMatch).slice(0,4).map(({name,media,differences})=>({name,media,differences})),previewExamples:rows.filter(row=>row.previewDifferences).slice(0,2).map(({name,media,previewDifferences})=>({name,media,previewDifferences}))},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{socket?.close();browser.kill();});
