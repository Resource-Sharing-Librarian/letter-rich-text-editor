(async()=>{
 const checks=[];const assert=(value,message)=>{if(!value)throw new Error(message);checks.push(message);};
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Editor did not open');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]'),pane=group.querySelector('.email-message-editor'),module=window.letterModules['upload-xsl-xml'];
  const xml='<notification_data><format>PHYSICAL</format><items><item><call_number>A</call_number><available_items><available_item><location_name>North</location_name></available_item></available_items><shelving_location><string>One</string><string>Two</string></shelving_location></item><item><call_number/><available_items><available_item><location_name/></available_item></available_items><shelving_location><string>Three</string></shelving_location></item></items></notification_data>';
  question.querySelector('[data-email-existing-xsl]').value='<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:template match="/"><html><body><div class="messageBody"><p>Blank</p></div></body></html></xsl:template></xsl:stylesheet>';
  question.querySelector('[data-email-existing-xml]').value=xml;question.querySelector('[data-email-existing-xsl]').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();await wait(()=>!pane.closest('[data-email-editor-step]').hidden);
  const change=(input,value)=>{input.value=value;if(input.tagName==='SELECT'&&input.value!==value)throw new Error('Missing choice '+value);input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));};
  const caret=target=>{target.focus();const range=document.createRange();range.selectNodeContents(target);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));};
  const add=(kind,target=pane)=>{caret(target);group.querySelector('[data-email-add-condition="'+kind+'"]').click();};
  const key=path=>{const result=Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths.includes(path));if(!result)throw new Error('Missing field '+path);return result;};
  const body=()=>group.querySelector('[name="emailBody"]').value;
  const generated=()=>module.applyTemplateReplacements(module.getSessionTemplate(),{emailBody:body()});
  const preview=(sample=xml)=>new DOMParser().parseFromString(module.buildFallbackPreview(sample,{emailBody:body()},generated()),'text/html').body.textContent;
  function message(section,text){section.querySelector(':scope > [data-email-section-body]').textContent=text;pane.dispatchEvent(new Event('input',{bubbles:true}));}
  function notEmpty(get,field,base=''){
   change(get().querySelector('[data-email-value-kind]'),'normalize-space');
   const variable=()=>get().querySelector('.email-value-bubbles > .email-value-bubbles');
   change(variable().querySelector(':scope > [data-email-value-field]'),field);if(base)change(variable().querySelector('[data-email-value-base]'),base);
   change(get().querySelector('[data-email-comparison-operator]'),'notEquals');
  }
  add('helper');let helper=pane.querySelector('[data-email-helper]');change(helper.querySelector('[data-email-helper-name]'),'avail');change(helper.querySelector('[data-email-value-field]'),key('notification_data/items/item/available_items/available_item'));
  add('visual');const latest=()=>Array.from(pane.querySelectorAll('[data-email-condition]')).filter(node=>!node.closest('[data-email-helper]')).at(-1);
  notEmpty(latest,key('$avail/location_name'));message(latest(),'HELP_TOKEN');
  assert(preview().includes('HELP_TOKEN')&&!preview(xml.replace('>North<','><')).includes('HELP_TOKEN'),'XML helper retains node-set values and exposes child fields');
  add('helper');helper=Array.from(pane.querySelectorAll('[data-email-helper]')).at(-1);change(helper.querySelector('[data-email-helper-name]'),'headerImage');change(helper.querySelector('[data-email-helper-mode]'),'content');
  add('choose',helper.querySelector('[data-email-section-body]'));
  const branch=helper.querySelector('[data-email-branch="when"]');change(branch.querySelector('[data-email-edit-condition-field]'),key('notification_data/format'));change(branch.querySelector('[data-email-edit-condition-operator]'),'equalsExactly');change(branch.querySelector('[data-email-edit-condition-value]'),'PHYSICAL');message(branch,'https://example.edu/header.png');message(helper.querySelector('[data-email-branch="otherwise"]'),'');
  add('visual');notEmpty(latest,key('$headerImage'));message(latest(),'HEADER_TOKEN');
  assert(preview().includes('HEADER_TOKEN')&&!preview(xml.replace('PHYSICAL','DIGITAL')).includes('HEADER_TOKEN'),'Conditional helper uses Choose/Otherwise and is empty when no header is selected');
  assert(!preview().includes('https://example.edu/header.png'),'Helper definitions do not appear as message content');
  const helpers=()=>Array.from(pane.querySelectorAll('[data-email-helper]'));
  helpers().at(-1).querySelector('[data-email-remove-condition]').click();let rejected=false;try{generated();}catch(_){rejected=true;}
  assert(rejected,'Deleting a helper rejects unresolved references instead of silently emitting them');
  group.querySelector('[data-email-command="undo"]').click();assert(preview().includes('HEADER_TOKEN')&&helpers().length===2,'Undo restores helper definitions and their variable choices');
  group.querySelector('[data-email-command="redo"]').click();assert(helpers().length===1,'Redo removes the helper again');group.querySelector('[data-email-command="undo"]').click();
  change(helpers()[0].querySelector('[data-email-helper-name]'),'1invalid');rejected=false;try{generated();}catch(_){rejected=true;}assert(rejected,'Invalid helper names are rejected');group.querySelector('[data-email-command="undo"]').click();
  group.querySelector('[data-email-clear-message]').click();assert(!Object.values(module.metadataTokens).some(field=>field.userHelper),'Clear removes helper choices along with their definitions');
  add('repeat');let outer=pane.querySelector('[data-email-repeat]');change(outer.querySelector('.email-repeat-field'),key('notification_data/items/item'));
  add('visual',outer.querySelector('[data-email-section-body]'));const within=()=>outer.querySelector('[data-email-condition]');notEmpty(within,key('notification_data/items/item/call_number'),key('notification_data/items/item'));message(within(),'CALL_TOKEN');
  add('repeat',outer.querySelector('[data-email-section-body]'));const inner=outer.querySelector('[data-email-repeat]');change(inner.querySelector('.email-repeat-field'),key('notification_data/items/item/shelving_location/string'));change(inner.querySelector('[data-email-repeat-base-control]'),key('notification_data/items/item'));message(inner,'SHELF_TOKEN');
  assert((preview().match(/CALL_TOKEN/g)||[]).length===1,'Current-item condition uses each item’s call number separately');
  assert((preview().match(/SHELF_TOKEN/g)||[]).length===3,'Nested repeat selects only the shelving locations of its current item');
  assert(!pane.querySelector('[data-email-edit-xpath]')&&!Array.from(pane.querySelectorAll('[data-email-repeat-xpath]')).some(input=>!input.hidden),'Helpers, relative conditions, and nested repeats were built with no XPath input');
  change(within().querySelector('[data-email-value-base]'),key('notification_data/items/item/shelving_location'));rejected=false;try{generated();}catch(_){rejected=true;}assert(rejected,'Fields outside a selected starting point are rejected');
  return {passed:true,checks};
 }catch(error){return {passed:false,checks,error:error.message,stack:error.stack};}
})()
