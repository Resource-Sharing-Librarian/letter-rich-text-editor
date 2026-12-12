(async()=>{
 const checks=[];const assert=(value,message)=>{if(!value)throw new Error(message);checks.push(message);};
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Editor did not open');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]'),pane=group.querySelector('.email-message-editor'),module=window.letterModules['upload-xsl-xml'];
  const sample='<notification_data><partner_name>North</partner_name><format>PHYSICAL</format><items><item>A</item><item>B</item></items></notification_data>';
  const xsl=question.querySelector('[data-email-existing-xsl]'),xml=question.querySelector('[data-email-existing-xml]');
  const load=async source=>{xsl.value=source;xml.value=sample;xsl.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();await wait(()=>!pane.closest('[data-email-editor-step]').hidden);};
  await load(conditionTestSource);
  const route=Array.from(pane.querySelectorAll('.email-condition-section')).find(section=>Array.from(section.children).some(child=>child.classList.contains('email-condition-rule') && child.textContent.trim()==='$useCourierRouting')) || Array.from(pane.querySelectorAll('code')).find(code=>code.textContent==='$useCourierRouting')?.closest('.email-condition-section');
  assert(Boolean(route),'The named courier-routing condition is editable');
  assert(route.querySelectorAll('[data-email-comparison]').length===3,'All three list-membership tests use value bubbles');
  assert(!route.querySelector('[data-email-edit-xpath]'),'Courier routing needs no XPath textarea');
  assert(route.querySelectorAll('[data-email-value-kind]').length>=15,'Joined and trimmed list values are nested editable bubbles');
  assert(!pane.querySelector('[data-email-edit-xpath]'),'All imported message conditions use editable bubbles');
  const body=()=>group.querySelector('[name="emailBody"]').value;
  assert(module.getUnchangedTemplate({emailBody:body()})===conditionTestSource.replace(/\r\n/g,'\n').trim(),'Displaying expanded bubble logic preserves untouched source');
  for(const input of route.querySelectorAll('[data-email-value-literal]'))input.dispatchEvent(new Event('input',{bubbles:true}));
  const edited=module.applyTemplateReplacements(module.getSessionTemplate(),{emailBody:body()});
  assert(!new DOMParser().parseFromString(edited,'application/xml').querySelector('parsererror') && edited.includes('contains('),'Editing the expanded rule exports valid conditions');
  await load('<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:template match="/"><html><body><div class="messageBody"><p>Start</p></div></body></html></xsl:template></xsl:stylesheet>');
  const change=(input,value)=>{input.value=value;input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));};
  const caret=()=>{pane.focus();const range=document.createRange();range.selectNodeContents(pane);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));};
  caret();group.querySelector('[data-email-add-condition="visual"]').click();
  const comparison=()=>pane.querySelector('[data-email-comparison]');
  const values=()=>Array.from(comparison().children).filter(child=>child.classList.contains('email-value-bubbles'));
  change(values()[0].querySelector(':scope > [data-email-value-kind]'),'text');change(values()[0].querySelector('[data-email-value-literal]'),'|North|South|');change(comparison().querySelector('[data-email-comparison-operator]'),'contains');
  change(values()[1].querySelector(':scope > [data-email-value-kind]'),'concat');
  const parts=()=>Array.from(values()[1].children).filter(child=>child.classList.contains('email-value-bubbles'));
  change(parts()[0].querySelector('[data-email-value-literal]'),'|');change(parts()[1].querySelector('[data-email-value-kind]'),'normalize-space');
  change(parts()[1].querySelector(':scope > .email-value-bubbles > [data-email-value-kind]'),'field');
  const key=Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths[0]==='notification_data/partner_name');
  change(parts()[1].querySelector('[data-email-value-field]'),key);
  values()[1].querySelector(':scope > [data-email-add-value-part]').click();change(parts()[2].querySelector('[data-email-value-literal]'),'|');
  let section=pane.querySelector('[data-email-condition]');section.querySelector('[data-email-section-body]').textContent='MATCH_TOKEN';pane.dispatchEvent(new Event('input',{bubbles:true}));
  const state=()=>({emailBody:body()}),source=()=>module.applyTemplateReplacements(module.getSessionTemplate(),state());
  assert(!pane.querySelector('[data-email-edit-xpath]'),'A new nested membership rule uses only bubble controls');
  assert(module.buildFallbackPreview(sample,state(),source()).includes('MATCH_TOKEN'),'Scratch membership matches a complete list entry');
  assert(!module.buildFallbackPreview(sample.replace('>North<','>Nor<'),state(),source()).includes('MATCH_TOKEN'),'Scratch membership rejects a partial list entry');
  assert(module.buildFallbackPreview(sample.replace('>North<','> North <'),state(),source()).includes('MATCH_TOKEN'),'Trim-spaces bubble handles surrounding spaces');
  section.querySelector('[data-email-add-rule="and"]').click();section=pane.querySelector('[data-email-condition]');
  const sentence=section.querySelector('.email-condition-sentence'),format=Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths[0]==='notification_data/format');
  change(sentence.querySelector('[data-email-edit-condition-field]'),format);change(sentence.querySelector('[data-email-edit-condition-operator]'),'equalsExactly');change(sentence.querySelector('[data-email-edit-condition-value]'),'PHYSICAL');
  assert(module.buildFallbackPreview(sample,state(),source()).includes('MATCH_TOKEN') && !module.buildFallbackPreview(sample.replace('PHYSICAL','DIGITAL'),state(),source()).includes('MATCH_TOKEN'),'Complex value bubbles combine with standard AND rules');
  section.querySelector('[data-email-add-rule="not"]').click();
  assert(!module.buildFallbackPreview(sample,state(),source()).includes('MATCH_TOKEN'),'NOT can wrap a complex bubble group');
  const text=value=>({text:value}),number=value=>({number:String(value)}),call=(name,...args)=>({call:name,args});
  const items=Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths[0]==='notification_data/items/item');
  const examples=[
    ['number of items',call('count',{field:items}),number(2)],
    ['text length',call('string-length',text('abc')),number(3)],
    ['text before',call('substring-before',text('abc//def'),text('//')),text('abc')],
    ['text after',call('substring-after',text('abc//def'),text('//')),text('def')],
    ['number value',call('number',text('10')),number(10)],
    ['text value',call('string',number(10)),text('10')],
    ['quoted joined text',call('concat',text("It's "),text('a "book"')),text('It\'s a "book"')],
    ['variable comparison',{field:key},call('normalize-space',text(' North '))]
  ];
  for(const [name,left,right] of examples){
    const emailBody=JSON.stringify([{condition:{comparison:{left,operator:'equals',right}},children:[{text:'VALUE_TOKEN'}]}]);
    const state={emailBody},generated=module.applyTemplateReplacements(module.getSessionTemplate(),state);
    assert(module.buildFallbackPreview(sample,state,generated).includes('VALUE_TOKEN'),'Value bubbles evaluate '+name);
  }
  let invalid=false;try{module.renderEmailBody(JSON.stringify([{condition:{comparison:{left:number('bad'),operator:'equals',right:number(1)}},children:[]}]),{});}catch(_){invalid=true;}
  assert(invalid,'Invalid numeric bubbles are rejected');
  return {passed:true,checks};
 }catch(error){return {passed:false,checks,error:error.message,stack:error.stack};}
})()
