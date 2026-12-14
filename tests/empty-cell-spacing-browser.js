(async()=>{
 const checks=[];const assert=(test,message)=>{if(!test)throw new Error(message);checks.push(message);};
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Editor did not load');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));await new Promise(resolve=>setTimeout(resolve,100));
  const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
  const question=form.querySelector('[data-email-source-question]'),group=form.querySelector('.email-message-field[data-letter-question="upload-xsl-xml"]'),pane=group.querySelector('.email-message-editor'),module=window.letterModules['upload-xsl-xml'];
  question.querySelector('[data-email-existing-xsl]').value='<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:template match="/"><html><body><div class="messageBody"><p>Original</p><table border="0"><tr><td></td><td><p><br/></p></td></tr></table></div></body></html></xsl:template></xsl:stylesheet>';
  question.querySelector('[data-email-existing-xml]').value='<notification_data><title>Book</title></notification_data>';question.querySelector('[data-email-existing-xsl]').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();await wait(()=>!pane.closest('[data-email-editor-step]').hidden);
  const generated=()=>new DOMParser().parseFromString(module.applyTemplateReplacements(module.getSessionTemplate(),{emailBody:group.querySelector('[name="emailBody"]').value}),'application/xml');
  pane.querySelector('p').textContent='Updated';pane.dispatchEvent(new Event('input',{bubbles:true}));
  assert(generated().querySelectorAll('td')[0].childNodes.length===0,'Editing elsewhere keeps an originally empty table cell empty');
  assert(generated().querySelectorAll('td')[1].querySelector('p br'),'An intentional blank paragraph is retained');
  const cell=pane.querySelector('.email-layout-td'),paragraph=cell.querySelector('p');paragraph.textContent='Typed in cell';pane.dispatchEvent(new Event('input',{bubbles:true}));
  assert(generated().querySelectorAll('td')[0].textContent==='Typed in cell','Text entered in the empty-cell editing host is exported');
  paragraph.replaceChildren(document.createElement('br'));cell.append(paragraph.cloneNode(true));pane.dispatchEvent(new Event('input',{bubbles:true}));
  assert(generated().querySelectorAll('td')[0].querySelectorAll('p').length===2,'Intentional additional paragraphs are retained');
  return {passed:true,checks};
 }catch(error){return {passed:false,checks,error:error.message,stack:error.stack};}
})()
