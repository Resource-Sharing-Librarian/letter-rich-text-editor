// Rebuild the complete customized-XSL item inventory through visible bubble controls.
// Source XPath is read as a test specification, never entered into an editor field.
(async()=>{
 const checks=[],results=[];const ns='http://www.w3.org/1999/XSL/Transform';
 const assert=(test,message)=>{if(!test)throw new Error(message);checks.push(message);};
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Editor did not load');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]'),pane=group.querySelector('.email-message-editor'),module=window.letterModules['upload-xsl-xml'];
  const parser=new DOMParser(),original=parser.parseFromString(conditionTestSource,'application/xml');
  const elements=doc=>Array.from(doc.getElementsByTagNameNS(ns,'*'));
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
   if(fn)return {kind:fn[1],args:(fn[2].trim()?(split(fn[2],',')||[fn[2]]):[]).map(arg=>value(arg,context,depth+1))};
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
   else if(plan.kind==='predicate'){const previous=ruleSection;ruleSection=()=>get().querySelector('.email-value-predicate');build(plan.predicate);ruleSection=previous;}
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
  // Inventory is taken from the source. The source letter itself is never loaded
  // into the editor; only the empty scaffold and sample XML above are loaded.
  group.querySelector('[data-email-clear-message]').click();
  const templates=Array.from(original.documentElement.children).filter(node=>node.namespaceURI===ns && node.localName==='template' && node.hasAttribute('name'));
  const inDefinition=node=>{for(let parent=node.parentNode;parent;parent=parent.parentNode)if(parent.namespaceURI===ns&&parent.localName==='template')return parent.hasAttribute('name');return false;};
  const definitions=new Map();
  const reference=parser.parseFromString('<xsl:stylesheet xmlns:xsl="'+ns+'" version="1.0"><xsl:template match="/"><catalog/></xsl:template></xsl:stylesheet>','application/xml');
  for(const template of templates)reference.documentElement.append(reference.importNode(template,true));
  const referenceBody=reference.querySelector('catalog');
  const toolValue=(get,index=0)=>{const controls=get().querySelector(':scope > .email-condition-heading > .email-helper-controls');return Array.from(controls.children).filter(node=>node.classList.contains('email-value-bubbles'))[index] || controls.querySelector(':scope > div > .email-value-bubbles');};
  const fresh=(kind,target)=>{const before=new Set(pane.querySelectorAll('.email-condition-section'));add(kind,target);return Array.from(pane.querySelectorAll('.email-condition-section')).find(node=>!before.has(node));};
  const appendText=(target,text)=>{target.append(document.createTextNode(text));pane.dispatchEvent(new Event('input',{bubbles:true}));};
  const rootBody=node=>node.querySelector(':scope > [data-email-section-body]');
  function buildAt(get,plan){const previous=ruleSection;ruleSection=get;build(plan);ruleSection=previous;}
  function fillPredicate(get,plan){change(toolValue(get).querySelector(':scope > [data-email-value-kind]'),'predicate');const previous=ruleSection;ruleSection=()=>toolValue(get).querySelector('.email-value-predicate');build(plan);ruleSection=previous;}
  function buildCall(node,target){
   const call=fresh('call',target),get=()=>call;change(call.querySelector('[data-email-block-select]'),node.getAttribute('name'));
   for(const arg of Array.from(node.children).filter(child=>child.localName==='with-param')){
    const row=()=>Array.from(get().querySelectorAll('[data-email-block-argument]')).find(row=>row.querySelector('[data-email-argument-name]').value===arg.getAttribute('name'));
    fillValue(()=>row().querySelector(':scope > .email-value-bubbles'),arg.hasAttribute('select')?value(arg.getAttribute('select'),arg):{kind:'text',value:arg.textContent});
   }
   return call;
  }
  function buildHelper(node,target){
   const helper=fresh('helper',target),get=()=>helper;change(helper.querySelector('[data-email-helper-name]'),node.getAttribute('name'));
   if(node.hasAttribute('select')){
    const select=node.getAttribute('select');let plan;try{plan=value(select,node);}catch(_){plan={kind:'predicate',predicate:rule(select,node)};}
    if(plan.kind==='predicate')fillPredicate(get,plan.predicate);else fillValue(()=>toolValue(get),plan);
   }else{change(helper.querySelector('[data-email-helper-mode]'),'content');buildContent(node,rootBody(helper));}
   return helper;
  }
  function buildContent(parent,target){
   for(const node of parent.childNodes){
    if(node.nodeType===3){if(node.nodeValue.trim() || !/[\r\n]/.test(node.nodeValue))appendText(target,node.nodeValue);continue;}
    if(node.nodeType!==1)continue;
    if(node.namespaceURI!==ns){if(node.localName==='br')add('spacer',target);else buildContent(node,target);continue;}
    if(node.localName==='param')continue;
    if(node.localName==='text'){appendText(target,node.textContent);continue;}
    if(node.localName==='variable'){buildHelper(node,target);continue;}
    if(node.localName==='call-template'){buildCall(node,target);continue;}
    if(node.localName==='value-of'){const tool=fresh('computed',target);fillValue(()=>toolValue(()=>tool),value(node.getAttribute('select'),node));continue;}
    if(node.localName==='if'){
     const section=fresh('visual',target);const get=()=>Array.from(target.querySelectorAll(':scope > [data-email-condition]')).at(-1);buildAt(get,rule(node.getAttribute('test'),node));buildContent(node,rootBody(get()));continue;
    }
    if(node.localName==='choose'){
     const choice=fresh('choose',target),choiceBody=rootBody(choice),whens=Array.from(node.children).filter(child=>child.localName==='when');
     const branches=()=>Array.from(choiceBody.children).filter(child=>child.dataset.emailBranch==='when');
     while(branches().length<whens.length)Array.from(choice.querySelectorAll(':scope > .email-condition-heading .email-add-branch')).find(button=>button.textContent==='Add IF branch').click();
     whens.forEach((when,index)=>{const get=()=>branches()[index];get().querySelector(':scope > .email-condition-heading > .email-condition-actions > [data-email-rule-bubbles]').click();buildAt(get,rule(when.getAttribute('test'),when));buildContent(when,rootBody(get()));});
     const otherwise=Array.from(node.children).find(child=>child.localName==='otherwise');if(otherwise)buildContent(otherwise,rootBody(choiceBody.querySelector(':scope > [data-email-branch="otherwise"]')));continue;
    }
    throw new Error('No bubble driver for '+node.localName);
   }
  }
  // Declare every reusable block and its parameters first, so calls can select
  // other blocks by name without importing any definition from the supplied XSL.
  for(const template of templates){
   const section=fresh('block',pane);change(section.querySelector('[data-email-block-name]'),template.getAttribute('name'));definitions.set(template.getAttribute('name'),section);
   for(const parameter of Array.from(template.children).filter(child=>child.namespaceURI===ns&&child.localName==='param')){
    section.querySelector('[data-email-add-parameter]').click();const row=Array.from(section.querySelectorAll('[data-email-block-parameter]')).at(-1);change(row.querySelector('[data-email-parameter-name]'),parameter.getAttribute('name'));
    const arg=elements(original).find(node=>node.localName==='with-param' && node.getAttribute('name')===parameter.getAttribute('name') && (node.getAttribute('select')||'').startsWith('notification_data/'));
    if(arg)change(row.querySelector('[data-email-parameter-sample]'),field(arg.getAttribute('select')));
   }
  }
  for(const template of templates){
   try{buildContent(template,rootBody(definitions.get(template.getAttribute('name'))));results.push({kind:'block',name:template.getAttribute('name'),status:'rebuilt'});}
   catch(error){results.push({kind:'block',name:template.getAttribute('name'),status:'blocked',reason:error.message});}
  }
  // Put the source's message-local helper values into this catalog's root scope;
  // local helper values inside block definitions were constructed in those blocks.
  const helpers=elements(original).filter(node=>node.localName==='variable'&&!inDefinition(node));
  for(const helper of helpers){try{buildHelper(helper,pane);referenceBody.append(reference.importNode(helper,true));results.push({kind:'helper',name:helper.getAttribute('name'),status:'rebuilt'});}catch(error){results.push({kind:'helper',name:helper.getAttribute('name'),status:'blocked',reason:error.message});}}
  function contextFor(node){
   const loops=[];for(let parent=node.parentNode;parent;parent=parent.parentNode)if(parent.namespaceURI===ns&&parent.localName==='for-each')loops.unshift(parent);
   let target=pane,ref=referenceBody;
   for(const loop of loops){const selected=value(loop.getAttribute('select'),loop),section=fresh('repeat',target);change(section.querySelector('.email-repeat-field'),selected.value);if(selected.base)change(section.querySelector('[data-email-repeat-base-control]'),selected.base);target=rootBody(section);const copy=reference.importNode(loop.cloneNode(false),true);ref.append(copy);ref=copy;}
   return {target,ref};
  }
  const calls=elements(original).filter(node=>node.localName==='call-template'&&!inDefinition(node)&&definitions.has(node.getAttribute('name')));
  for(const call of calls){try{const {target,ref}=contextFor(call);buildCall(call,target);ref.append(reference.importNode(call,true));results.push({kind:'call',name:call.getAttribute('name'),status:'rebuilt'});}catch(error){results.push({kind:'call',name:call.getAttribute('name'),status:'blocked',reason:error.message});}}
  const calculated=elements(original).filter(node=>node.localName==='value-of'&&!inDefinition(node)&&/\w[\w-]*\s*\(/.test(node.getAttribute('select')||''));
  for(const item of calculated){try{const {target,ref}=contextFor(item),tool=fresh('computed',target);fillValue(()=>toolValue(()=>tool),value(item.getAttribute('select'),item));ref.append(reference.importNode(item,true));results.push({kind:'calculated',expression:item.getAttribute('select'),status:'rebuilt'});}catch(error){results.push({kind:'calculated',expression:item.getAttribute('select'),status:'blocked',reason:error.message});}}
  function imagePlan(src,node){const parts=[],expressions=[];let index=0;for(const match of src.matchAll(/\{([^{}]+)\}/g)){if(match.index>index){parts.push({kind:'text',value:src.slice(index,match.index)});expressions.push("'"+src.slice(index,match.index)+"'");}parts.push(value(match[1],node));expressions.push(match[1]);index=match.index+match[0].length;}if(index<src.length){parts.push({kind:'text',value:src.slice(index)});expressions.push("'"+src.slice(index)+"'");}return {plan:parts.length===1?parts[0]:{kind:'concat',args:parts},expression:expressions.length===1?expressions[0]:'concat('+expressions.join(', ')+')'};}
  const images=Array.from(original.getElementsByTagName('img'));
  for(const item of images){try{
   const {target,ref}=contextFor(item),src=imagePlan(item.getAttribute('src'),item),guard=fresh('visual',target),get=()=>Array.from(target.querySelectorAll(':scope > [data-email-condition]')).at(-1);
   buildAt(get,{left:{kind:'string',args:[src.plan]},operator:'notEquals',right:{kind:'text',value:''}});
   const image=fresh('image',rootBody(get()));fillValue(()=>toolValue(()=>image),src.plan);
   const alt=item.getAttribute('alt') || '';if(alt.includes('{')){const checkbox=image.querySelector('[data-email-compute-alt]');checkbox.checked=true;checkbox.dispatchEvent(new Event('change',{bubbles:true}));fillValue(()=>toolValue(()=>image,1),imagePlan(alt,item).plan);}else change(image.querySelector('[data-email-image-alt]'),alt);
   for(const name of ['width','height'])if(item.hasAttribute(name))change(image.querySelector('[data-email-image-'+name+']'),item.getAttribute(name));
   const refGuard=reference.createElementNS(ns,'xsl:if');refGuard.setAttribute('test','string('+src.expression+") != ''");refGuard.append(reference.importNode(item,true));ref.append(refGuard);
   results.push({kind:'image',name:item.getAttribute('src'),status:'rebuilt'});
  }catch(error){results.push({kind:'image',name:item.getAttribute('src'),status:'blocked',reason:error.message});}}
  assert(!pane.querySelector('[data-email-edit-xpath]')&&!Array.from(pane.querySelectorAll('[data-email-repeat-xpath]')).some(input=>!input.hidden),'No XPath editor or manual path field was used');
  const generatedSource=module.applyTemplateReplacements(module.getSessionTemplate(),{emailBody:body()});
  const generatedDoc=parser.parseFromString(generatedSource,'application/xml');assert(!generatedDoc.querySelector('parsererror'),'The scratch-built catalog exports valid XML');
  const text=root=>{const copy=root.cloneNode(true);copy.querySelectorAll('head,style,script').forEach(node=>node.remove());return copy.textContent.replace(/\s/g,'');};
  const cases=conditionTestCases.map(item=>{const root=document.createElement('div');root.innerHTML=module.buildFallbackPreview(item.xml,{emailBody:body()},generatedSource);return {...item,fallbackText:text(root),fallbackImages:Array.from(root.querySelectorAll('img')).map(img=>(img.getAttribute('src')||'').trim()).sort()};});
  return {passed:results.every(row=>row.status==='rebuilt'),inventory:Object.fromEntries(['block','helper','call','calculated','image'].map(kind=>[kind,{total:results.filter(row=>row.kind===kind).length,rebuilt:results.filter(row=>row.kind===kind&&row.status==='rebuilt').length}])),blocked:results.filter(row=>row.status!=='rebuilt'),checks,artifacts:{originalSafe:module.buildPreviewSafeXsl(new XMLSerializer().serializeToString(reference)),generatedSafe:module.buildPreviewSafeXsl(generatedSource),cases}};
 }catch(error){return {passed:false,checks,error:error.message,stack:error.stack,results};}
})()
