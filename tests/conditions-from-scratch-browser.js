// Pass the supplied XSL as the second live-upload.cjs argument. It stays outside the repository.
(async()=>{
 const checks=[];const assert=(test,message)=>{if(!test)throw new Error(message);checks.push(message);};
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Editor did not open');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));
  await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]');
  const pane=group.querySelector('.email-message-editor'),module=window.letterModules['upload-xsl-xml'];
  const parser=new DOMParser(),ns='http://www.w3.org/1999/XSL/Transform';
  const original=parser.parseFromString(conditionTestSource,'application/xml');
  const sites=Array.from(original.getElementsByTagNameNS(ns,'*')).filter(node=>['if','when','for-each'].includes(node.localName));
  assert(sites.length>0,'The supplied XSL contains conditions and loops to rebuild');
  const sample='<notification_data><items><item><shelving_location><string>A</string><string>B</string></shelving_location></item><item><shelving_location><string>C</string></shelving_location></item></items></notification_data>';
  question.querySelector('[data-email-existing-xsl]').value='<xsl:stylesheet xmlns:xsl="'+ns+'" version="1.0"><xsl:template match="/"><html><body><div class="messageBody"><p>Start</p></div></body></html></xsl:template></xsl:stylesheet>';
  question.querySelector('[data-email-existing-xml]').value=sample;
  question.querySelector('[data-email-existing-xsl]').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();await wait(()=>!pane.closest('[data-email-editor-step]').hidden);
  const body=()=>group.querySelector('[name="emailBody"]').value;
  const change=(input,value)=>{input.value=value;input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));};
  const caret=target=>{target.focus();const range=document.createRange();range.selectNodeContents(target);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));};
  const add=(kind,target=pane)=>{caret(target);group.querySelector('[data-email-add-condition="'+kind+'"]').click();};
  const rendered=()=>parser.parseFromString('<root xmlns:xsl="'+ns+'">'+module.renderEmailBody(body(),{})+'</root>','application/xml');
  for(const [index,site] of sites.entries()){
   group.querySelector('[data-email-clear-message]').click();
   const repeat=site.localName==='for-each',choose=site.localName==='when';
   add(repeat?'repeat':choose?'choose':'xpath');
   let section=pane.querySelector(repeat?'[data-email-repeat]':choose?'[data-email-branch="when"]':'[data-email-condition]');
   const expression=site.getAttribute(repeat?'select':'test');
   if(repeat){change(section.querySelector('.email-repeat-field'),'__xpath');change(section.querySelector('[data-email-repeat-xpath]'),expression);}
   else{
    if(choose){section.querySelector('[data-email-rule-xpath]').click();section=pane.querySelector('[data-email-branch="when"]');}
    change(section.querySelector('[data-email-edit-xpath]'),expression);
   }
   section.querySelector('[data-email-section-body]').textContent='scratch-'+index;pane.dispatchEvent(new Event('input',{bubbles:true}));
   const result=rendered();assert(!result.querySelector('parsererror'),'Scratch rule '+(index+1)+' produces valid XML');
   const rebuilt=result.getElementsByTagNameNS(ns,site.localName)[0];
   assert(rebuilt?.getAttribute(repeat?'select':'test')===expression.trim(),'Scratch '+site.localName+' '+(index+1)+' preserves the exact source expression');
   if(choose)assert(result.getElementsByTagNameNS(ns,'otherwise').length===1,'Scratch choice retains its Otherwise branch');
  }
  group.querySelector('[data-email-clear-message]').click();add('repeat');
  let outer=pane.querySelector('[data-email-repeat]');change(outer.querySelector('.email-repeat-field'),'__xpath');change(outer.querySelector('[data-email-repeat-xpath]'),'notification_data/items/item');
  add('repeat',outer.querySelector('[data-email-section-body]'));
  let inner=outer.querySelector('[data-email-repeat]');change(inner.querySelector('.email-repeat-field'),'__xpath');change(inner.querySelector('[data-email-repeat-xpath]'),'shelving_location/string');inner.querySelector('[data-email-section-body]').textContent='NESTED_TOKEN';pane.dispatchEvent(new Event('input',{bubbles:true}));
  const state={emailBody:body()},generated=module.applyTemplateReplacements(module.getSessionTemplate(),state);
  const preview=module.buildFallbackPreview(sample,state,generated);
  assert((preview.match(/NESTED_TOKEN/g)||[]).length===3,'A scratch nested repeat evaluates relative paths from each current item');
  change(inner.querySelector('[data-email-repeat-xpath]'),'contains(');
  let rejected=false;try{module.renderEmailBody(body(),{});}catch(_){rejected=true;}
  assert(rejected,'Malformed custom repeat XPath is rejected');
  change(inner.querySelector('[data-email-repeat-xpath]'),'');rejected=false;try{module.renderEmailBody(body(),{});}catch(_){rejected=true;}
  assert(rejected,'Empty custom repeat XPath is rejected');
  change(inner.querySelector('.email-repeat-field'),Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths[0]==='notification_data/items/item/shelving_location/string'));
  assert(!rendered().querySelector('parsererror'),'A custom repeat can switch back to an XML variable');
  return {passed:true,sites:sites.length,checks};
 }catch(error){return {passed:false,checks,error:error.message,stack:error.stack};}
})()
