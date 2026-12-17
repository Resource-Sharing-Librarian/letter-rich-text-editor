const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),context=vm.createContext({window:{}});
vm.runInContext(fs.readFileSync(path.join(root,'shared/email-editor.js'),'utf8'),context);
vm.runInContext(fs.readFileSync(path.join(root,'letters/registry.js'),'utf8'),context);
const letters=[];
for(const id of context.window.letterIds.filter(id=>!['upload-xsl-xml','document-delivery-notification-letter'].includes(id))){
 vm.runInContext(fs.readFileSync(path.join(root,'letters',id,'letter-module.js'),'utf8'),context);
 const module=context.window.letterModules[id],source=fs.readFileSync(path.join(root,module.definition.templateFile),'utf8');
 letters.push({id,source,safe:module.buildPreviewSafeXsl(source),samples:Object.entries(module.previewSamples).map(([key,sample])=>({key,label:sample.label,xml:fs.readFileSync(path.join(root,sample.file),'utf8')}))});
}
const file=process.argv[2]||path.join(os.tmpdir(),'saved-letter-layout-input.json');fs.writeFileSync(file,JSON.stringify({letters},null,2));console.log(file);
