// Optional live-browser check using installed Chrome and Node 22, with no npm dependencies.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawn} = require('node:child_process');
const delay = ms => new Promise(resolve => setTimeout(resolve,ms));
const site = process.argv[2] || 'https://resource-sharing-librarian.github.io/letter-rich-text-editor/';
const chrome = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const profile = fs.mkdtempSync(path.join(os.tmpdir(),'letter-editor-live-'));
const browser = spawn(chrome,['--headless=new','--disable-gpu','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{windowsHide:true,stdio:'ignore'});
let socket;
(async()=>{
  let port;
  for(let attempt=0;attempt<100;attempt++) {
    try {port=fs.readFileSync(path.join(profile,'DevToolsActivePort'),'utf8').split(/\r?\n/)[0];break;}catch(_){await delay(100);}
  }
  if(!port)throw new Error('Chrome did not start');
  const pages=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(pages.find(page=>page.type==='page').webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true});});
  let id=0;
  const pending=new Map();
  socket.addEventListener('message',event=>{
    const message=JSON.parse(event.data);
    const request=pending.get(message.id);
    if(request){pending.delete(message.id);clearTimeout(request.timeout);message.error?request.reject(new Error(JSON.stringify(message.error))):request.resolve(message.result);}
  });
  const send=(method,params={})=>new Promise((resolve,reject)=>{
    const requestId=++id;
    const timeout=setTimeout(()=>{pending.delete(requestId);reject(new Error(method+' timed out'));},45000);
    pending.set(requestId,{resolve,reject,timeout});socket.send(JSON.stringify({id:requestId,method,params}));
  });
  await send('Page.enable');
  await send('Page.navigate',{url:site});
  const scriptName=process.argv[4] || 'live-upload-browser.js';
  if(path.basename(scriptName)!==scriptName)throw new Error('The browser check must be a file in tests.');
  const script=fs.readFileSync(path.join(__dirname,scriptName),'utf8');
  const source=process.argv[3] ? fs.readFileSync(process.argv[3],'utf8') : '';
  const cases=process.env.LETTER_EDITOR_CHECK_INPUT ? JSON.parse(fs.readFileSync(process.env.LETTER_EDITOR_CHECK_INPUT,'utf8')).cases.map(({name,xml})=>({name,xml})) : [];
  const response=await send('Runtime.evaluate',{expression:'globalThis.conditionTestSource='+JSON.stringify(source)+';globalThis.conditionTestCases='+JSON.stringify(cases)+';\n'+script,awaitPromise:true,returnByValue:true});
  if(response.exceptionDetails)throw new Error(JSON.stringify(response.exceptionDetails));
  const result=response.result.value;
  if(result.artifacts){
    if(!process.env.LETTER_EDITOR_CHECK_OUTPUT)throw new Error('Set LETTER_EDITOR_CHECK_OUTPUT to save the independent-comparison inputs.');
    fs.writeFileSync(process.env.LETTER_EDITOR_CHECK_OUTPUT,JSON.stringify(result.artifacts));delete result.artifacts;
    result.artifactFile=process.env.LETTER_EDITOR_CHECK_OUTPUT;
  }
  console.log(JSON.stringify({site,...result},null,2));
  if(!result.passed)process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{socket?.close();browser.kill();});
