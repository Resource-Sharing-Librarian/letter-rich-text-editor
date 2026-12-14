(async()=>{
 const wait=async test=>{const end=Date.now()+16000;while(!test()){if(Date.now()>end)throw new Error('Preview did not finish');await new Promise(resolve=>setTimeout(resolve,30));}};
 try{
  await wait(()=>document.querySelector('[data-email-editor-step="upload-xsl-xml"]'));await new Promise(resolve=>setTimeout(resolve,100));
  const rows=[];
  for(const name of ['hold/full','physical/USPS','digital/article','digital/book']){
   document.querySelector('#reset-button').click();await new Promise(resolve=>setTimeout(resolve,50));
   const form=document.querySelector('#builder-form');form.elements.letterType.value='upload-xsl-xml';form.elements.letterType.dispatchEvent(new Event('change',{bubbles:true}));
   const question=form.querySelector('[data-email-source-question]'),xsl=question.querySelector('[data-email-existing-xsl]'),xml=question.querySelector('[data-email-existing-xml]');
   xsl.value=conditionTestSource;xml.value=conditionTestCases.find(item=>item.name===name).xml;xsl.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#submit-button').click();await wait(()=>!document.querySelector('[data-email-editor-step="upload-xsl-xml"]').hidden);
   document.querySelector('#submit-button').click();const preview=document.querySelector('#rendered-preview');await wait(()=>preview.getAttribute('aria-busy')==='false' && preview.querySelector('table'));
   const inspect=selector=>{const element=preview.querySelector(selector);if(!element)return null;const style=getComputedStyle(element);return {tag:element.tagName,fontSize:style.fontSize,fontFamily:style.fontFamily,lineHeight:style.lineHeight,width:style.width,borderTopWidth:style.borderTopWidth,padding:style.padding};};
   rows.push({name,nativeXslt:typeof XSLTProcessor==='function',embeddedPrintCssPresent:preview.innerHTML.includes('@page') || preview.innerHTML.includes('.rsSlip.digitalSlip'),slip:inspect('.rsSlip'),emphasis:inspect('.locCallValue'),copyright:inspect('.copyrightNotice'),pages:preview.querySelectorAll('.preview-paper').length});
  }
  return {passed:true,rows};
 }catch(error){return {passed:false,error:error.message,stack:error.stack};}
})()
