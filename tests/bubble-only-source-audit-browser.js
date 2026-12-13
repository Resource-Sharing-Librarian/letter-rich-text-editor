// Rebuild source rules using only visible bubble controls on a blank stylesheet.
// Source XPath is read as a test specification, never entered into an editor field.
(async()=>{
 const checks=[],results=[];const ns='http://www.w3.org/1999/XSL/Transform';
 const assert=(test,message)=>{if(!test)throw new Error(message);checks.push(message);};
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Editor did not load');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]'),pane=group.querySelector('.email-message-editor'),module=window.letterModules['upload-xsl-xml'];
  const parser=new DOMParser(),original=parser.parseFromString(conditionTestSource,'application/xml'),rebuilt=original.cloneNode(true);
  const elements=doc=>Array.from(doc.getElementsByTagNameNS(ns,'*'));
  const sites=elements(original).filter(node=>['if','when','for-each'].includes(node.localName)),copies=elements(rebuilt).filter(node=>['if','when','for-each'].includes(node.localName));
  const sample=conditionTestCases.find(item=>item.name==='physical/USPS')?.xml || conditionTestCases[0]?.xml;assert(Boolean(sample),'Rich synthetic XML is available without importing the source letter');
  question.querySelector('[data-email-existing-xsl]').value='<xsl:stylesheet xmlns:xsl="'+ns+'" version="1.0"><xsl:template match="/"><html><body><div class="messageBody"><p>Blank</p></div></body></html></xsl:template></xsl:stylesheet>';
  question.querySelector('[data-email-existing-xml]').value=sample;question.querySelector('[data-email-existing-xsl]').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();await wait(()=>!pane.closest('[data-email-editor-step]').hidden);
  const body=()=>group.querySelector('[name="emailBody"]').value;
  const field=path=>{const key=Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths.includes(path));if(!key)throw new Error('No bubble choice for '+path);return key;};
  function binding(name,context){
   for(let anchor=context;anchor?.parentNode;anchor=anchor.parentNode)for(let node=anchor.previousSibling;node;node=node.previousSibling)if(node.namespaceURI===ns && ['variable','param'].includes(node.localName) && node.getAttribute('name')===name)return node;
   return Array.from(original.documentElement.children).find(node=>node.namespaceURI===ns && ['variable','param'].includes(node.localName) && node.getAttribute('name')===name);
  }
  function resolveParam(node){
   const template=node.parentNode,name=template.getAttribute('name');
   const callers=elements(original).filter(item=>item.localName==='call-template' && item.getAttribute('name')===name);
   const args=callers.map(call=>Array.from(call.children).find(arg=>arg.localName==='with-param' && arg.getAttribute('name')===node.getAttribute('name'))).filter(Boolean);
   if(args.length && new Set(args.map(arg=>arg.getAttribute('select'))).size===1)return args[0];
   return node;
  }
  function split(text,separator){let level=0,quote='',start=0;const parts=[];for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c===quote)quote='';continue;}if(c==="'"||c==='"'){quote=c;continue;}if(c==='('||c==='[')level++;else if(c===')'||c===']')level--;if(!level && text.slice(i,i+separator.length)===separator && (separator===',' || (/\s/.test(text[i-1]||'')&&/\s/.test(text[i+separator.length]||'')))){parts.push(text.slice(start,i));start=i+separator.length;i=start-1;}}if(!parts.length)return null;parts.push(text.slice(start));return parts;}
  function peel(text){text=text.trim();while(text.startsWith('(')&&text.endsWith(')')){let level=0,quote='',whole=true;for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c===quote)quote='';continue;}if(c==="'"||c==='"'){quote=c;continue;}if(c==='(')level++;else if(c===')')level--;if(!level && i<text.length-1){whole=false;break;}}if(!whole)break;text=text.slice(1,-1).trim();}return text;}
  function value(input,context,depth=0){
   if(depth>25)throw new Error('Cyclic or deeply nested value');const text=peel(input);
   if(/^'[^']*'$|^"[^"]*"$/.test(text))return {kind:'text',value:text.slice(1,-1)};
   if(/^-?\d+(?:\.\d+)?$/.test(text))return {kind:'number',value:text};
   const variable=text.match(/^\$([\w.-]+)(\/[\w./-]+)?$/);
   const helperKey=Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths.includes(text));
   if(variable && helperKey)return {kind:'field',value:helperKey};
   if(variable){let node=binding(variable[1],context);if(node?.localName==='param')node=resolveParam(node);const select=node?.getAttribute('select');if(!select)throw new Error('No bubble-only definition for $'+variable[1]);return value(select+(variable[2]||''),node,depth+1);}
   const fn=text.match(/^([\w-]+)\(([\s\S]*)\)$/);
   if(fn)return {kind:fn[1],args:(split(fn[2],',')||[fn[2]]).map(arg=>value(arg,context,depth+1))};
   if(!text.startsWith('notification_data/') && !text.startsWith('$')){
    for(let parent=context.parentNode;parent;parent=parent.parentNode)if(parent.namespaceURI===ns && parent.localName==='for-each'){
     const base=parent.getAttribute('select');if(base.startsWith('notification_data/'))return {kind:'field',value:field(base+'/'+text),base:field(base)};
    }
   }
   return {kind:'field',value:field(text)};
  }
  function rule(input,context,depth=0){
   if(depth>25)throw new Error('Cyclic condition');const text=peel(input);
   for(const join of ['or','and']){const parts=split(text,join);if(parts)return {join,children:parts.map(part=>rule(part,context,depth+1))};}
   if(text.startsWith('not(')&&text.endsWith(')'))return {not:rule(text.slice(4,-1),context,depth+1)};
   if(/^\$[\w.-]+$/.test(text)){const node=binding(text.slice(1),context),select=node?.getAttribute('select');if(select)return rule(select,node,depth+1);}
   const fn=text.match(/^(contains|starts-with|boolean)\(([\s\S]*)\)$/);
   if(fn){const args=split(fn[2],',')||[fn[2]];return {left:value(args[0],context),operator:({contains:'contains','starts-with':'startsWith',boolean:'true'})[fn[1]],right:args[1]?value(args[1],context):{kind:'text',value:''}};}
   let level=0,quote='';for(let i=0;i<text.length;i++){const c=text[i];if(quote){if(c===quote)quote='';continue;}if(c==="'"||c==='"'){quote=c;continue;}if(c==='('||c==='[')level++;else if(c===')'||c===']')level--;if(!level && /[=!<>]/.test(c)){const op=/^(?:!=|>=|<=|=|>|<)/.exec(text.slice(i))?.[0];if(!op)break;return {left:value(text.slice(0,i),context),operator:({'=':'equals','!=':'notEquals','>':'greater','<':'less','>=':'greaterOrEqual','<=':'lessOrEqual'})[op],right:value(text.slice(i+op.length),context)};}}
   return {left:value(text,context),operator:'true',right:{kind:'text',value:''}};
  }
  const change=(input,value)=>{if(!input)throw new Error('Missing bubble control');input.value=value;if(input.tagName==='SELECT'&&input.value!==value)throw new Error('Bubble option unavailable: '+value);input.dispatchEvent(new Event(input.tagName==='SELECT'?'change':'input',{bubbles:true}));};
  const caret=target=>{target.focus();const range=document.createRange();range.selectNodeContents(target);range.collapse(false);getSelection().removeAllRanges();getSelection().addRange(range);document.dispatchEvent(new Event('selectionchange'));};
  const add=(kind,target=pane)=>{caret(target);group.querySelector('[data-email-add-condition="'+kind+'"]').click();};
  function fillValue(get,plan){
   change(get().querySelector(':scope > [data-email-value-kind]'),plan.kind);
   if(plan.kind==='field'){change(get().querySelector(':scope > [data-email-value-field]'),plan.value);if(plan.base)change(get().querySelector(':scope > [data-email-value-base]'),plan.base);}
   else if(['text','number'].includes(plan.kind))change(get().querySelector(':scope > [data-email-value-literal]'),plan.value);
   else{
    const args=()=>Array.from(get().children).filter(node=>node.classList.contains('email-value-bubbles'));
    while(args().length<plan.args.length)get().querySelector(':scope > [data-email-add-value-part]').click();
    plan.args.forEach((part,index)=>fillValue(()=>args()[index],part));
   }
  }
  function fillComparison(get,plan){
   const values=()=>Array.from(get().children).filter(child=>child.classList.contains('email-value-bubbles'));
   fillValue(()=>values()[0],plan.left);change(get().querySelector(':scope > [data-email-comparison-operator]'),plan.operator);
   if(!['true','false'].includes(plan.operator))fillValue(()=>values()[1],plan.right);
  }
  let ruleSection=()=>Array.from(pane.querySelectorAll('[data-email-condition]')).filter(node=>!node.closest('[data-email-helper]')).at(-1);
  const section=()=>ruleSection();
  const treeChild=node=>Array.from(node.children).filter(child=>child.classList.contains('email-condition-logic-group')||child.classList.contains('email-condition-sentence')||child.hasAttribute('data-email-comparison'));
  function build(plan,path=[]){
   const get=()=>{let node=treeChild(section().querySelector(':scope > .email-condition-heading > .email-condition-expression'))[0];for(const index of path)node=treeChild(node)[index];return node;};
   if(get().classList.contains('email-condition-sentence'))get().querySelector('[data-email-rule-bubbles]').click();
   if(plan.not){get().querySelector(':scope > .email-condition-inline-actions [data-email-rule-op="not"]').click();build(plan.not,[...path,0]);return;}
   if(plan.join){
    get().querySelector(':scope > .email-condition-inline-actions [data-email-rule-op="'+plan.join+'"]').click();
    const [first,...rest]=plan.children;build(first,[...path,0]);build(rest.length===1?rest[0]:{join:plan.join,children:rest},[...path,1]);return;
   }
   fillComparison(get,plan);
  }
  function defineHelpers(expression){
   if(expression.includes('$avail')){
    add('helper');let helper=pane.querySelector('[data-email-helper]');change(helper.querySelector('[data-email-helper-name]'),'avail');
    change(helper.querySelector('[data-email-value-field]'),field('notification_data/items/physical_item_display_for_printing/available_items/available_item'));
    assert(Boolean(Object.keys(module.metadataTokens).find(key=>module.metadataTokens[key].paths[0]==='$avail/location_name')),'XML helper exposes child fields without XPath');
   }
   if(expression.includes('$headerImage')){
    add('helper');const helper=pane.querySelector('[data-email-helper]');change(helper.querySelector('[data-email-helper-name]'),'headerImage');change(helper.querySelector('[data-email-helper-mode]'),'content');
    const content=helper.querySelector('[data-email-section-body]');add('visual',content);
    const previous=ruleSection;ruleSection=()=>helper.querySelector('[data-email-condition]');
    build(rule("notification_data/incoming_request/format='PHYSICAL'",sites[0]));
    section().querySelector('[data-email-section-body]').textContent='https://example.edu/header.png';pane.dispatchEvent(new Event('input',{bubbles:true}));ruleSection=previous;
    assert(Object.keys(module.metadataTokens).some(key=>module.metadataTokens[key].paths[0]==='$headerImage'),'Conditional helper is available in variable bubbles');
   }
  }
  for(const [index,site] of sites.entries()){
   const expression=site.getAttribute(site.localName==='for-each'?'select':'test');
   try{
    group.querySelector('[data-email-clear-message]').click();
    defineHelpers(expression);
    if(site.localName==='for-each'){const selected=value(expression,site);add('repeat');change(pane.querySelector('.email-repeat-field'),selected.value);if(selected.base)change(pane.querySelector('[data-email-repeat-base-control]'),selected.base);}
    else{
     const plan=rule(expression,site);add('visual');
     build(plan);
    }
    assert(!pane.querySelector('[data-email-edit-xpath]') && !Array.from(pane.querySelectorAll('[data-email-repeat-xpath]')).some(input=>!input.hidden),'Rule '+(index+1)+' uses no XPath input');
    const rendered=parser.parseFromString('<root xmlns:xsl="'+ns+'">'+module.renderEmailBody(body(),{})+'</root>','application/xml');
    if(rendered.querySelector('parsererror'))throw new Error('Generated XML is invalid');
    const compiled=Array.from(rendered.getElementsByTagNameNS(ns,site.localName==='for-each'?'for-each':'if')).at(-1)?.getAttribute(site.localName==='for-each'?'select':'test');if(!compiled)throw new Error('No generated rule');
    copies[index].setAttribute(site.localName==='for-each'?'select':'test',compiled);results.push({site:index+1,kind:site.localName,status:'rebuilt',expression});
   }catch(error){results.push({site:index+1,kind:site.localName,status:'blocked',expression,reason:error.message});}
  }
  const generatedSource=new XMLSerializer().serializeToString(rebuilt);
  const normalizeText=root=>{const copy=root.cloneNode(true);copy.querySelectorAll('head,style,script').forEach(node=>node.remove());return copy.textContent.replace(/\s/g,'');};
  const comparisonCases=conditionTestCases.map(item=>{const root=document.createElement('div');root.innerHTML=module.buildFallbackPreview(item.xml,{emailBody:'[]'},generatedSource);return {...item,fallbackText:normalizeText(root),fallbackImages:Array.from(root.querySelectorAll('img')).map(image=>(image.getAttribute('src')||'').trim()).sort()};});
  return {passed:results.every(row=>row.status==='rebuilt'),sites:results.length,rebuilt:results.filter(row=>row.status==='rebuilt').length,blocked:results.filter(row=>row.status==='blocked'),checks,artifacts:{originalSafe:module.buildPreviewSafeXsl(conditionTestSource),generatedSafe:module.buildPreviewSafeXsl(generatedSource),cases:comparisonCases}};
 }catch(error){return {passed:false,checks,error:error.message,stack:error.stack,results};}
})()
