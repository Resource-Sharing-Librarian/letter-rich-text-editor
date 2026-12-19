const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const context = vm.createContext({window:{}});
vm.runInContext(read('letters/registry.js'),context);
const ids = Array.from(context.window.letterIds);
assert.deepEqual(ids, ['upload-xsl-xml','analytics-letter','api-based-letter','automatic-loans-renew-notice','document-delivery-notification-letter'], 'Only supplied Alma defaults and the upload workspace are available');
const pendingIds=['pull-slip-letter','pick-from-shelf','borrowing-receive-slip','resource-sharing-return-slip-letter','resource-sharing-shipping-slip-letter','ful-hold-shelf-request-slip-letter'];
const html = read('index.html');
const selector = html.match(/<select name="letterType">([\s\S]*?)<\/select>/)[1];
const choices = Array.from(selector.matchAll(/<option value="([^"]+)"/g), match => match[1]).filter(Boolean);
assert.deepEqual(choices, ids, 'The selector and registry must agree');
assert(html.includes('<h1>Letter Rich Text Editor</h1>'));
vm.runInContext(read('shared/email-editor.js'),context);
for (const id of ids) {
  vm.runInContext(read(`letters/${id}/letter-module.js`),context);
  const module = context.window.letterModules[id];
  const isDelivery = id === 'document-delivery-notification-letter';
  const isUpload = id === 'upload-xsl-xml';
  assert.equal(module.previewFormat,'email');
  assert(module.beginnerMode, id + ' must use the simplified editor');
  assert.deepEqual(Array.from(module.stateFields),isDelivery ? ['emailBody','deliverySignIn'] : ['emailBody']);
  for (const hook of ['composeQuestions','initializeQuestions','handleFormSubmit','prepareEditorAssets','getUnchangedTemplate','applyTemplateReplacements']) assert.equal(typeof module[hook], 'function', `Missing shared editor hook: ${hook}`);
  const sources = [module.definition.templateFile, ...Object.values(module.previewSamples).map(sample=>sample.file)];
  for (const file of sources) {
    assert(file.startsWith(`./letters/${id}/`),'Letter assets stay in their own folder');
    assert(fs.existsSync(path.join(root,file)),`Missing source: ${file}`);
  }
  const questions = module.composeQuestions(read(`letters/${id}/questions.html`),read('shared/email-editor.html'));
  assert.equal(questions.includes('data-delivery-method'), isDelivery, id + ' must scope the sign-in choice to Document Delivery');
  assert.equal(questions.includes('data-email-insert="download-link'), isDelivery, id + ' must scope download inserts to Document Delivery');
  assert(questions.includes('data-email-editor-step='));
  assert.equal(Boolean(module.requiresSourceUpload), isUpload);
  assert(questions.includes('data-delivery-tools') && questions.includes('data-email-add-condition="if"'), id + ' must offer the simplified tools');
  assert(!questions.includes('email-advanced-conditions'), id + ' must hide advanced conditions');
  if (isUpload) {
    assert(questions.includes('data-email-source-file="xsl"') && questions.includes('data-email-source-file="xml"'));
    assert(questions.includes('data-email-change-sources') && questions.includes('Restore Uploaded XSL'));
  } else {
    assert(!questions.includes('data-email-source-question') && !questions.includes('data-email-use-sources'), id + ' must open directly for editing');
    assert(questions.includes('data-email-toolbar-upload="xsl"') && questions.includes('data-email-toolbar-upload="xml"'), id + ' must offer both uploads in the editor');
  }
  assert(!/name="(?:loginMethod|downloadLinkText|departmentEmail)"/.test(questions),'Obsolete setup questions stay removed');
  if (isDelivery) {
    assert(questions.includes('data-delivery-method required'), 'Document Delivery must require a sign-in method');
    assert(read(`letters/${id}/alma-default.xsl`).includes('<xsl:stylesheet'),'The separate Alma default is preserved');
  }
  if(['analytics-letter','api-based-letter','automatic-loans-renew-notice'].includes(id)) {
    const xml=read(`letters/${id}/sample.xml`);
    assert(module.definition.templateFile.endsWith('/alma-default.xsl'),'New letters start with the supplied Alma XSL');
    assert(!/(::enc::|csus\.edu|Sacramento|01CALS|Moddison|bkristie)/i.test(xml),'New public samples must be anonymized');
    for(const match of xml.matchAll(/<([^\s<>]+(?:password|checksum|_mask|pin_number)[^\s<>]*)[^>]*>([^<]+)<\//gi)) assert(!match[2].trim()||/^(true|false)$/.test(match[2].trim()),'Authentication values must be cleared while true/false policy flags may remain');
    const safe=module.buildPreviewSafeXsl(read(module.definition.templateFile));
    assert(safe.includes('name="salutation"')&&safe.includes('name="mainTableStyleCss"'),'Shared notification includes must be available in preview');
  }
  if(module.previewFormat==='print') {
    assert(!/@@[A-Z][A-Z_]+@@/.test(read(module.definition.templateFile)),'Old builder settings must be resolved in the editor starting XSL');
    for(const key of module.getAllowedPreviewSamples()) assert(questions.includes(`data-preview-sample="${key}"`),'Every saved XML sample must have a preview button');
  }
}
for (const directory of fs.readdirSync(path.join(root,'letters'),{withFileTypes:true})) {
  if (directory.isDirectory() && !ids.includes(directory.name)) {
    const assets = fs.readdirSync(path.join(root,'letters',directory.name));
    if(pendingIds.includes(directory.name)) {
      assert(assets.some(file=>file.endsWith('.xml')),`${directory.name} must keep its XML samples`);
      assert(!assets.some(file=>file.endsWith('.xsl')),`${directory.name} must not retain the removed builder templates`);
      assert(assets.every(file=>file==='.gitkeep'||file.endsWith('.xml')||['letter-module.js','questions.html'].includes(file)),`${directory.name} retains only XML and pending setup files`);
      continue;
    }
    assert(assets.every(file=>file==='.gitkeep' || /\.(?:xsl|xml)$/.test(file)),`${directory.name} may store source XSL/XML without adding editor implementation files`);
    if (assets.some(file=>file!=='.gitkeep')) {
      assert(assets.some(file=>file.endsWith('.xsl')) && assets.some(file=>file.endsWith('.xml')),`${directory.name} must retain both a template and sample XML`);
    }
  }
}
const sample = read('letters/document-delivery-notification-letter/sample-document-delivery-notification.xml');
assert(sample.includes('<name>Odinson, Thor</name>'));
assert(!/(Christopher|Sacramento|01CALS|::enc::|s3\.amazonaws)/i.test(sample),'Preview XML remains anonymized');
for (const file of ['app.js','bootstrap.js','shared/email-editor.js','server.cjs']) new vm.Script(read(file),{filename:file});
console.log('Validation passed (four named letters and uploads use the simplified editor, independent assets, and reserved future-letter source folders).');
