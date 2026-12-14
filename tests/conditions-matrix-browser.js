(async()=>{
 const checks=[],failures=[],results=[];
 const assert=(test,message)=>{if(!test)throw new Error(message);checks.push(message);};
 const wait=async(test,message)=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error(message);await new Promise(resolve=>setTimeout(resolve,30));}};
 try {
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'),'Editor did not load');await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),module=window.letterModules['upload-xsl-xml'];
  const xsl=question.querySelector('[data-email-existing-xsl]'),xml=question.querySelector('[data-email-existing-xml]');
  const group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]'),pane=group.querySelector('.email-message-editor');
  const parser=new DOMParser(),ns='http://www.w3.org/1999/XSL/Transform';
  const escape=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const tag=(name,value)=>value===null?'':'<'+name+'>'+escape(value)+'</'+name+'>';
  const base={group:'REQ-123',format:'PHYSICAL',material:'Book',partner:'Remote Library',partnerCode:'OTHER',pod:'Other Pod',borrowing:'Other Institution',renewals:'true',orgName:'ORG_NAME_TOKEN',orgDescription:'ORG_DESCRIPTION_TOKEN',city:'ORG_CITY_TOKEN',availLocation:'AVAILABLE_LOCATION_TOKEN',availCall:'AVAILABLE_CALL_TOKEN',metadataCall:'METADATA_CALL_TOKEN',requestMetadata:'<dc:rlterms_callNumber>EMBEDDED_CALL_TOKEN</dc:rlterms_callNumber>',itemCall:'ITEM_CALL_TOKEN',items:2,shelving:2,needed:'DATE_TOKEN',note:'NOTE_TOKEN',email:'EMAIL_TOKEN',assignee:'ASSIGNEE_TOKEN',level:'SERVICE_TOKEN',language:'en',title:'BOOK_TOKEN',author:'AUTHOR_TOKEN',journal:'JOURNAL_TOKEN',article:'ARTICLE_TOKEN',year:'YEAR_TOKEN',volume:'VOLUME_TOKEN',issue:'ISSUE_TOKEN',pages:'PAGES_TOKEN',chapter:'CHAPTER_TOKEN',chapterTitle:'CHAPTER_TITLE_TOKEN',chapterAuthor:'CHAPTER_AUTHOR_TOKEN',edition:'EDITION_TOKEN',itemYear:'ITEM_YEAR_TOKEN'};
  function makeXml(overrides={}) {
   const o={...base,...overrides};
   let items='';
   for(let i=0;i<(typeof o.items==='number'?o.items:0);i++)items+='<physical_item_display_for_printing>'+tag('title','ITEM_'+(i+1)+'_TOKEN')+tag('library_name','ITEM_LIBRARY_TOKEN')+tag('call_number',o.itemCall)+tag('edition',o.edition)+tag('publication_date',o.itemYear)+'<available_items><available_item>'+tag('location_name',o.availLocation)+tag('call_number',o.availCall)+'</available_item></available_items><shelving_location>'+Array.from({length:o.shelving},(_,j)=>tag('string','SHELF_'+(j+1)+'_TOKEN')).join('')+'</shelving_location></physical_item_display_for_printing>';
   const itemBlock=o.items===null?'':'<items>'+items+'</items>';
   return '<notification_data><general_data><letter_name>CONDITION_HEADER_TOKEN</letter_name></general_data>'+tag('group_qualifier',o.group)+tag('partner_name',o.partner)+tag('partner_code',o.partnerCode)+tag('pod_name',o.pod)+tag('renewals_allowed',o.renewals)+tag('assignee',o.assignee)+tag('level_of_service',o.level)+(o.language===null?'':'<languages>'+tag('string',o.language)+'</languages>')+'<organization_unit>'+tag('name',o.orgName)+tag('description',o.orgDescription)+'<address>'+tag('city',o.city)+'</address></organization_unit><incoming_request>'+tag('format',o.format)+tag('external_request_id',o.externalId===undefined?'prefix//12345':o.externalId)+tag('borrowing_institution',o.borrowing)+tag('request_metadata',o.requestMetadata)+(o.needed===null?'':'<needed_by_dummy>'+tag('full_date',o.needed)+'</needed_by_dummy>')+tag('needed_by',o.needed)+tag('note',o.note)+tag('requester_email',o.email)+'</incoming_request><metadata>'+tag('title',o.title)+tag('author',o.author)+tag('journal_title',o.journal)+tag('normalized_title',o.article)+tag('publication_date',o.year)+tag('volume',o.volume)+tag('issue',o.issue)+tag('pages',o.pages)+tag('chapter',o.chapter)+tag('chapter_title',o.chapterTitle)+tag('chapter_author',o.chapterAuthor)+tag('material_type',o.material)+tag('call_number',o.metadataCall)+'</metadata>'+itemBlock+'</notification_data>';
  }
  const cases=[];const add=(name,options={})=>cases.push({name,xml:makeXml(options)});
  add('hold/full',{group:''});add('hold/empty optional fields',{group:'',needed:'',note:'',email:'',assignee:'',level:''});add('hold/missing optional fields',{group:'',needed:null,note:null,email:null,assignee:null,level:null});
  add('hold/whitespace optional fields',{group:'',note:' ',email:' ',assignee:' ',level:' '});add('hold/no items',{group:'',items:0});add('hold/one item no shelving',{group:'',items:1,shelving:0});add('hold/missing call number',{group:'',itemCall:null});add('hold/empty call number',{group:'',itemCall:''});
  add('physical/USPS');add('physical/network Courier',{pod:'California State Network'});add('physical/west Courier',{pod:'West Coast Courier Pod'});add('physical/west Pending',{pod:'West Coast Pending Pod'});add('physical/member partner Courier',{partner:'Sacramento'});add('physical/external ID Courier',{group:'prefix-01STMARYSCA-suffix'});
  add('physical/Rapid partner Courier',{partnerCode:'RapidILL',partner:'Sacramento State - University Library'});add('physical/Rapid institution Courier',{partnerCode:'RapidILL',borrowing:'California State University, Sacramento'});add('physical/non-Rapid institution USPS',{borrowing:'California State University, Sacramento'});add('physical/Rapid unrelated USPS',{partnerCode:'RapidILL'});
  add('physical/no renewals',{renewals:'false'});add('physical/spaced no renewals',{renewals:' false '});add('physical/uppercase renewal text',{renewals:'FALSE'});add('physical/missing renewal text',{renewals:null});add('physical/empty renewal text',{renewals:''});
  add('physical/empty fields',{author:'',volume:'',edition:'',pod:''});add('physical/missing fields',{author:null,volume:null,edition:null,pod:null});add('physical/whitespace fields',{author:' ',volume:' ',edition:' ',pod:' '});
  add('location/organization name',{availLocation:''});add('location/organization description',{availLocation:'',orgName:''});add('location/city',{availLocation:'',orgName:'',orgDescription:''});add('location/no fallback',{availLocation:'',orgName:'',orgDescription:'',city:''});
  add('call number/metadata',{availCall:''});add('call number/embedded XML',{availCall:'',metadataCall:''});add('call number/no fallback',{availCall:'',metadataCall:'',requestMetadata:''});
  add('ID/no prefix',{group:'',externalId:'12345'});add('ID/empty suffix',{group:'',externalId:'prefix//'});
  add('digital/article',{format:'DIGITAL',material:'Article'});add('digital/article empty fields',{format:'DIGITAL',material:'Article',journal:'',article:'',year:'',volume:'',issue:'',pages:'',availCall:'',availLocation:''});add('digital/article missing fields',{format:'DIGITAL',material:'Article',journal:null,article:null,year:null,volume:null,issue:null,pages:null,availCall:null,availLocation:null});add('digital/article whitespace',{format:'DIGITAL',material:'Article',journal:' ',article:' ',volume:' ',issue:' ',pages:' '});
  add('digital/book',{format:'DIGITAL'});add('digital/book empty fields',{format:'DIGITAL',title:'',chapter:'',chapterTitle:'',chapterAuthor:'',volume:'',pages:'',itemYear:''});add('digital/book missing fields',{format:'DIGITAL',title:null,chapter:null,chapterTitle:null,chapterAuthor:null,volume:null,pages:null,itemYear:null});add('digital/electronic empty items',{format:'DIGITAL',items:0});add('digital/electronic missing items',{format:'DIGITAL',items:null});add('digital/other material',{format:'DIGITAL',material:'Video'});add('other format',{format:'OTHER'});add('root/missing group',{group:null});add('root/whitespace group',{group:' '});add('missing language',{language:null});
  xsl.value=conditionTestSource;xml.value=cases[0].xml;xsl.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();
  await wait(()=>!pane.closest('[data-email-editor-step]').hidden,'The source did not import');
  const hasNative=typeof XSLTProcessor==='function';
  // Force both HTML branches through serialization, then remove this harmless
  // edit marker when comparing their conditional output with the original.
  for(const branch of pane.querySelectorAll('.email-layout-html')){
   const text=Array.from(branch.querySelectorAll('b,strong')).find(node=>!node.closest('.email-condition-heading') && node.textContent.trim());
   text.append(document.createTextNode('[editor-check]'));
  }
  pane.dispatchEvent(new Event('input',{bubbles:true}));
  // Exercise expanded complex rules as well as literal message edits.
  for(const input of pane.querySelectorAll('[data-email-comparison] [data-email-value-literal]'))input.dispatchEvent(new Event('input',{bubbles:true}));
  // Force newly editable values/images through their compilers while preserving
  // their values: string(value) and concat(image, '') are identity operations here.
  for(const tool of pane.querySelectorAll('[data-email-tool]')){
    const model=JSON.parse(tool.dataset.emailTool);if(!model.computed && !model.dynamicImage)continue;
    const mode=tool.querySelector('[data-email-value-kind]');mode.value=model.computed?'string':'concat';mode.dispatchEvent(new Event('change',{bubbles:true}));
  }
  const state={letterType:'upload-xsl-xml',emailBody:group.querySelector('[name="emailBody"]').value};
  const generated=await getTemplateText(state);
  assert(generated.includes('[editor-check]'),'The comparison tests edited/generated code, not only unchanged passthrough');
  const originalSafe=module.buildPreviewSafeXsl(conditionTestSource),generatedSafe=module.buildPreviewSafeXsl(generated);
  function native(source,xmlText){const processor=new XSLTProcessor();processor.importStylesheet(parser.parseFromString(source,'application/xml'));const result=processor.transformToFragment(parser.parseFromString(xmlText,'application/xml'),document);if(!result)throw new Error('Native XSLT returned no result');const host=document.createElement('div');host.append(result);return host;}
  const text=root=>{const copy=root.cloneNode(true);copy.querySelectorAll('head,style,script').forEach(node=>node.remove());return copy.textContent.replace(/\[editor-check\]/g,'').replace(/\s/g,'');};
  const images=root=>Array.from(root.querySelectorAll('img')).map(image=>(image.getAttribute('src')||'').trim()).sort();
  for(const item of cases){
   try {
    if(!hasNative){
      const host=document.createElement('div');host.innerHTML=module.buildFallbackPreview(item.xml,state,generated);
      results.push({...item,fallbackText:text(host),fallbackImages:images(host)});continue;
    }
    const expected=native(originalSafe,item.xml),actual=native(generatedSafe,item.xml);
    const fallbackHost=document.createElement('div');fallbackHost.innerHTML=module.buildFallbackPreview(item.xml,state,generated);
    const row={name:item.name,exportText:text(expected)===text(actual),exportImages:JSON.stringify(images(expected))===JSON.stringify(images(actual)),fallbackText:text(expected)===text(fallbackHost),fallbackImages:JSON.stringify(images(expected))===JSON.stringify(images(fallbackHost))};
    if(!row.exportText || !row.fallbackText){const exp=text(expected),act=!row.exportText?text(actual):text(fallbackHost);let pos=0;while(pos<exp.length&&exp[pos]===act[pos])pos++;row.difference={expected:exp.slice(Math.max(0,pos-50),pos+160),actual:act.slice(Math.max(0,pos-50),pos+160)};}
    if(!row.exportImages || !row.fallbackImages)row.images={expected:images(expected),exported:images(actual),fallback:images(fallbackHost)};
    results.push(row);
    if(!row.exportText || !row.exportImages || !row.fallbackText || !row.fallbackImages)failures.push(row);
   }catch(error){failures.push({name:item.name,error:error.message});}
  }
  if(!hasNative)return {passed:failures.length===0,count:cases.length,checks,referenceComparisonPending:true,artifacts:{originalSafe,generatedSafe,cases:results},failures};
  return {passed:failures.length===0,count:cases.length,checks,summary:{exportText:results.filter(item=>item.exportText).length,exportImages:results.filter(item=>item.exportImages).length,fallbackText:results.filter(item=>item.fallbackText).length,fallbackImages:results.filter(item=>item.fallbackImages).length},failures};
 }catch(error){return {passed:false,count:results.length,checks,error:error.message,stack:error.stack,failures};}
})()
