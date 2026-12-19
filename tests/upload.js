const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');
const submit = {dataset:{},setAttribute(){}};
const context = vm.createContext({window:{},document:{querySelector(){return submit;}},Event:class {}});
vm.runInContext(read('shared/email-editor.js'),context);
vm.runInContext(read('letters/upload-xsl-xml/letter-module.js'),context);
const upload = context.window.letterModules['upload-xsl-xml'];
const markup = upload.composeQuestions(read('letters/upload-xsl-xml/questions.html'),read('shared/email-editor.html'));
assert(markup.includes('data-email-source-file="xsl"') && markup.includes('data-email-source-file="xml"'));
assert(/data-email-existing-xsl required/.test(markup) && /data-email-existing-xml required/.test(markup));
assert(!markup.includes('Do you want to use existing XSL and XML?'));
assert(!/download-link-(?:local|saml|cas)/.test(markup),'Uploads must not inherit Document Delivery links');
assert(markup.includes('Restore Uploaded XSL') && !markup.includes('Replace With Alma Default XSL'));
assert(upload.validateState({emailBody:'[{"text":"Hello"}]'}),'The upload workspace cannot generate a placeholder letter');
for (const pair of [['',''],['<xsl:stylesheet/>',''],['','<notification_data/>']]) {
  assert.throws(()=>upload.applySessionSources(...pair),/both XSL and XML/);
}
const source = '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:include href="header.xsl"/><xsl:template name="head"><p>Custom header</p></xsl:template><xsl:template match="/"><html><body><p>Hello</p></body></html></xsl:template></xsl:stylesheet>';
const safe = upload.buildPreviewSafeXsl(source);
assert(source.includes('<xsl:include'),'Preview substitution must not change the uploaded source');
assert(!safe.includes('<xsl:include'));
assert.equal((safe.match(/<xsl:template\b[^>]*name="head"/g)||[]).length,1,'Preview helpers cannot duplicate uploaded named templates');
assert(safe.includes('<p>Custom header</p>'));
const step = {hidden:true,focus(){this.focused=true;}};
const error = {hidden:true,focus(){this.focused=true;}};
const xsl = {value:'',focus(){this.focused=true;}};
const xml = {value:'',focus(){}};
const choice = {value:'yes',setAttribute(){}};
const inputs = {hidden:false};
const listeners = {};
const question = {dataset:{},querySelector(selector){
  return {'[data-email-use-sources]':choice,'[data-email-source-inputs]':inputs,'[data-email-source-error]':error,'[data-email-existing-xsl]':xsl,'[data-email-existing-xml]':xml,
    '[data-email-apply-sources]':{click(){try{upload.applySessionSources(xsl.value,xml.value);}catch(issue){error.hidden=false;error.message=issue.message;}}}}[selector];
}};
const mount = {querySelector(selector){return selector.includes('.email-message-editor') ? null : selector.includes('data-email-editor-step') ? step : question;},closest(){return null;},addEventListener(type,fn){listeners[type]=fn;},dispatchEvent(){}};
upload.initializeQuestions(mount);
assert(step.hidden && !question.hidden && submit.textContent === 'Open editor');
assert(upload.handleFormSubmit().handled && step.hidden && error.focused && /both XSL and XML/.test(error.message));
question.dataset.emailFilesPending='1';
assert(/finish loading/.test(upload.handleFormSubmit().issue.message),'Submit waits for file reads before applying sources');
question.dataset.emailFilesPending='0';
upload.resetQuestions();
assert(step.hidden,'Reset keeps the editor closed');
console.log('Upload checks passed (source pairing, setup gate, file controls, preview includes, and isolation from Document Delivery).');
