(function registerUploadWorkspace() {
  const id = 'upload-xsl-xml';
  const templateFile = './letters/upload-xsl-xml/empty.xsl';
  // Preview placeholders stand in for Alma's shared includes. They are never
  // added to the exported stylesheet, and locally defined templates win.
  const previewTemplates = [
    '<xsl:template name="generalStyle"><style>body {font-family:Arial,sans-serif;}</style></xsl:template>',
    '<xsl:template name="bodyStyleCss">font-family:Arial,sans-serif;</xsl:template>',
    '<xsl:template name="head"><div style="background:#eeeeee;padding:16px;"><strong><xsl:value-of select="notification_data/general_data/letter_name"/></strong></div></xsl:template>',
    '<xsl:template name="lastFooter"><div style="background:#444444;color:#ffffff;padding:12px;text-align:center;"><xsl:value-of select="notification_data/organization_unit/name"/></div></xsl:template>',
    ...['header','letterHeader'].map(name => '<xsl:template name="'+name+'"><xsl:call-template name="head"/></xsl:template>'),
    ...['footer','letterFooter'].map(name => '<xsl:template name="'+name+'"><xsl:call-template name="lastFooter"/></xsl:template>'),
    ...['senderReceiver','mailReason','recordTitle','listStyleCss'].map(name => '<xsl:template name="'+name+'"/>')
  ];
  const editor = window.EmailEditor.create({
    letterId:id, defaultTemplateFile:templateFile, requireUploadedSources:true,
    previewIncludeTemplates:previewTemplates.join('')
  });
  window.letterModules = window.letterModules || {};
  window.letterModules[id] = {
    ...editor,
    requiresSourceUpload:true,
    get defaultEmailBody() {return editor.defaultEmailBody;},
    definition:{code:'UPLOAD',shortName:'Upload XSL and XML',almaLetter:'Uploaded Letter',chunks:['shell','real-template-file'],templateFile},
    previewSamples:{'uploaded-xml':{label:'Uploaded XML',file:'./letters/upload-xsl-xml/empty.xml'}},
    getAllowedPreviewSamples() {return ['uploaded-xml'];},
    validateState(state) {
      if (!editor.getSessionTemplate() || !editor.getSessionSampleXml()) return {fields:['existingXsl','existingXml'],message:'Upload or paste both XSL and XML, then submit to open the editor.'};
      return editor.validateMessage(state);
    },
    buildPreviewSafeXsl(source) {
      const existing = new Set(Array.from(source.matchAll(/<xsl:template\b[^>]*\bname\s*=\s*["']([^"']+)["']/g), match => match[1]));
      const missing = previewTemplates.filter(template => !existing.has(template.match(/name="([^"]+)"/)[1])).join('');
      return source.replace(/<xsl:(?:include|import)\b[^>]*\/\>\s*/g,'').replace(/(<xsl:(?:stylesheet|transform)\b[^>]*>)/, (_,opening) => opening + missing);
    }
  };
}());
