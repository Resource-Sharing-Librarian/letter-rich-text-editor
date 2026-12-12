const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const context = vm.createContext({window:{}});
vm.runInContext(read('letters/registry.js'),context);
const ids = Array.from(context.window.letterIds);
assert.deepEqual(ids, ['upload-xsl-xml','document-delivery-notification-letter'], 'Document Delivery and the upload workspace are the available options');
const html = read('index.html');
const selector = html.match(/<select name="letterType">([\s\S]*?)<\/select>/)[1];
const choices = Array.from(selector.matchAll(/<option value="([^"]+)"/g), match => match[1]).filter(Boolean);
assert.deepEqual(choices, ids, 'The selector and registry must agree');
assert(html.includes('<h1>Letter Rich Text Editor</h1>'));
vm.runInContext(read('shared/email-editor.js'),context);
for (const id of ids) {
  vm.runInContext(read(`letters/${id}/letter-module.js`),context);
  const module = context.window.letterModules[id];
  assert.equal(module.previewFormat,'email', 'Every configured letter uses the rich text editor');
  assert.deepEqual(Array.from(module.stateFields),['emailBody']);
  for (const hook of ['composeQuestions','initializeQuestions','handleFormSubmit','prepareEditorAssets','getUnchangedTemplate','applyTemplateReplacements']) assert.equal(typeof module[hook], 'function', `Missing shared editor hook: ${hook}`);
  const sources = [module.definition.templateFile, ...Object.values(module.previewSamples).map(sample=>sample.file)];
  for (const file of sources) {
    assert(file.startsWith(`./letters/${id}/`),'Letter assets stay in their own folder');
    assert(fs.existsSync(path.join(root,file)),`Missing source: ${file}`);
  }
  const questions = module.composeQuestions(read(`letters/${id}/questions.html`),read('shared/email-editor.html'));
  assert(questions.includes('data-email-editor-step='));
  assert(module.requiresSourceUpload ? questions.includes('data-email-source-file="xsl"') && questions.includes('data-email-source-file="xml"') : questions.includes('data-email-toolbar-upload="xsl"') && questions.includes('data-email-toolbar-upload="xml"'));
  assert(!/name="(?:loginMethod|downloadLinkText|departmentEmail)"/.test(questions),'Only the shared source setup is used');
  if (!module.requiresSourceUpload) assert(read(`letters/${id}/alma-default.xsl`).includes('<xsl:stylesheet'),'The separate Alma default is preserved');
}
for (const directory of fs.readdirSync(path.join(root,'letters'),{withFileTypes:true})) {
  if (directory.isDirectory() && !ids.includes(directory.name)) {
    assert.deepEqual(fs.readdirSync(path.join(root,'letters',directory.name)),['.gitkeep'],`${directory.name} must remain an empty starting point`);
  }
}
const sample = read('letters/document-delivery-notification-letter/sample-document-delivery-notification.xml');
assert(sample.includes('<name>Odinson, Thor</name>'));
assert(!/(Christopher|Sacramento|01CALS|::enc::|s3\.amazonaws)/i.test(sample),'Preview XML remains anonymized');
for (const file of ['app.js','bootstrap.js','shared/email-editor.js','server.cjs']) new vm.Script(read(file),{filename:file});
console.log('Validation passed (Document Delivery, upload workspace, shared editor, independent assets, and empty future-letter folders).');
