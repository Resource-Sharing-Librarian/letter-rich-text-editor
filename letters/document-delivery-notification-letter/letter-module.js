// This letter's default template and preview stay independent of other letters.
(function registerLetter() {
  const escapeXml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
  const requestMetadata = 'notification_data/resource_sharing_request/flat_d/';
  const itemMetadata = 'notification_data/phys_item_display/';
  const defaultTemplateFile = './letters/document-delivery-notification-letter/document-delivery-notification-letter.xsl';
  const metadataTokens = {
    'item-title': { label: 'Title', paths: [itemMetadata + 'title', requestMetadata + 'title', 'notification_data/resource_sharing_request/title'] },
    author: { label: 'Author', paths: [requestMetadata + 'author', itemMetadata + 'author'] },
    'journal-title': { label: 'Journal Title', paths: [requestMetadata + 'journal_title', 'notification_data/resource_sharing_request/journal_title'] },
    year: { label: 'Year', paths: [requestMetadata + 'year', requestMetadata + 'publication_date', itemMetadata + 'publication_date'] },
    volume: { label: 'Volume', paths: [requestMetadata + 'volume', itemMetadata + 'enum_a'] },
    issue: { label: 'Issue', paths: [requestMetadata + 'issue', itemMetadata + 'enum_b'] },
    pages: { label: 'Pages', paths: [requestMetadata + 'pages', requestMetadata + 'pages_normalized'] },
    'chapter-title': { label: 'Chapter Title', paths: [requestMetadata + 'chapter_title'] },
    'chapter-author': { label: 'Chapter Author', paths: [requestMetadata + 'chapter_author'] },
    publisher: { label: 'Publisher', paths: [requestMetadata + 'publisher', itemMetadata + 'publisher'] },
    'publication-place': { label: 'Place of Publication', paths: [requestMetadata + 'place_of_publication', itemMetadata + 'publication_place'] },
    edition: { label: 'Edition', paths: [requestMetadata + 'edition', itemMetadata + 'edition'] },
    isbn: { label: 'ISBN', paths: [requestMetadata + 'isbn', itemMetadata + 'isbn'] },
    issn: { label: 'ISSN', paths: [requestMetadata + 'issn', itemMetadata + 'issn'] },
    doi: { label: 'DOI', paths: [requestMetadata + 'doi'] },
    'oclc-number': { label: 'OCLC Number', paths: [requestMetadata + 'oclc_number'] },
    'material-type': { label: 'Material Type', paths: [requestMetadata + 'material_type', itemMetadata + 'material_type'] }
  };
  const miscTokens = {
    'patron-first-name': { label: 'Patron First Name', paths: ['notification_data/user_for_printing/first_name', 'notification_data/receivers/receiver[1]/user/first_name'] },
    'patron-last-name': { label: 'Patron Last Name', paths: ['notification_data/user_for_printing/last_name', 'notification_data/receivers/receiver[1]/user/last_name'] }
  };
  const previewIncludeTemplates = `
<xsl:template name="generalStyle">
  <style>body { font-family: Arial, sans-serif; color: #333; }</style>
</xsl:template>
<xsl:template name="bodyStyleCss">font-family: Arial, sans-serif; color: #333; margin: 0; padding: 0;</xsl:template>
<xsl:template name="senderReceiver">
  <div class="letter-sender-receiver"><xsl:value-of select="notification_data/user_for_printing/name"/><br/><xsl:value-of select="notification_data/organization_unit/name"/></div>
</xsl:template>
<xsl:template name="head">
  <div class="letter-header" style="background:#eeeeee; box-sizing:border-box; display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:78px; padding:12px 10px; width:100%;">
    <strong style="color:#242424; font-size:24px; line-height:1.1;"><xsl:value-of select="notification_data/general_data/letter_name"/></strong>
    <span style="color:#242424; font-size:12px; white-space:nowrap;"><xsl:value-of select="notification_data/general_data/current_date"/></span>
  </div>
</xsl:template>
<xsl:template name="lastFooter">
  <div class="letter-footer" style="background:#444444; box-sizing:border-box; color:#ffffff; font-size:18px; font-weight:bold; margin-top:14px; padding:10px 12px; text-align:center; width:100%;"><xsl:value-of select="notification_data/organization_unit/name"/></div>
</xsl:template>`;

  const signInMethods = ['local', 'saml', 'cas'];

  // Scope the choice to Alma's sign-in rows. A no-authentication delivery,
  // other URLs and unrelated custom conditions have their own rules.
  function signInRow(markup) {
    if (!markup?.startsWith('<xsl:if ')) return null;
    const method = markup.match(/^<xsl:if [^>]*\btest="notification_data\/download_url_(local|saml|cas)\s*!=\s*''"/)?.[1];
    return method && markup.includes('@@for_' + method + '_users@@') ? method : null;
  }

  function selectSignInRows(xsl, {deliverySignIn}) {
    if (!xsl || !signInMethods.includes(deliverySignIn) || !xsl.includes('@@for_')) return xsl;
    const xml = new DOMParser().parseFromString(xsl, 'application/xml');
    const ns = 'http://www.w3.org/1999/XSL/Transform';
    const serializer = new XMLSerializer();
    let changed = false;
    for (const node of Array.from(xml.getElementsByTagNameNS(ns, 'if'))) {
      const method = signInRow(serializer.serializeToString(node));
      if (method && method !== deliverySignIn) {
        node.remove();
        changed = true;
      }
    }
    // The introduction and maximum-views notice use the same three-way test.
    const anySignIn = /\(\(notification_data\/download_url_local\s*!=\s*''\s*\)\s*or\s*\(notification_data\/download_url_saml\s*!=\s*''\s*\)\s*or\s*\(notification_data\/download_url_cas\s*!=\s*''\s*\)\)/g;
    for (const node of xml.querySelectorAll('[test]')) {
      const test = node.getAttribute('test');
      const selected = test.replace(anySignIn, "(notification_data/download_url_" + deliverySignIn + " != '')");
      if (test !== selected) {
        node.setAttribute('test', selected);
        changed = true;
      }
    }
    return changed ? serializer.serializeToString(xml) : xsl;
  }

  // Preserve the original files. The starter's setup note is replaced by the
  // sign-in question, and Alma supplies the library name for the signature.
  function prepareStarter(nodes) {
    return nodes.map(node => {
      if (node.tag !== 'p') return node;
      const children = node.children;
      if (children.length === 4 && signInMethods.every((method, i) =>
        children[i].token === 'download-link-' + method)
        && children[3].children?.[0]?.text === '(Delete all but the one your campus uses, along with this note)') {
        return {tag:'p', children:[{token:'download-link', linkText:children[0].linkText}]};
      }
      if (children.at(-1)?.text === '(Library Name)') {
        return {tag:'p', children:[...children.slice(0, -1), {token:'xml-notification_data-organization_unit-name'}]};
      }
      return node;
    });
  }
  const editor = window.EmailEditor.create({
    letterId: 'document-delivery-notification-letter', metadataTokens, miscTokens,
    beginnerMode:true, prepareStarter,
    downloadInserts:['download-link'],
    downloadHint:'The download link uses the sign-in method you choose above.',
    prepareUpload(nodes) {
      // A saved letter can be reopened at a different campus. Bind a single
      // generated download link to the new choice, keeping its edited caption.
      const links = [];
      function collect(items) {
        for (const item of items) {
          if (/^download-link-(local|saml|cas)$/.test(item.token)) links.push(item);
          if (item.tag && item.children) collect(item.children);
        }
      }
      collect(nodes);
      if (links.length === 1) links[0].token = 'download-link';
      if (links.length === 3 && nodes.some(node => node.children?.[3]?.children?.[0]?.text?.startsWith('(Delete all but'))) return prepareStarter(nodes);
      return nodes;
    },
    isSourceVisible(markup, state) {
      const method = signInRow(markup);
      return !method || !state.deliverySignIn || method === state.deliverySignIn;
    },
    fieldNames: {
      'xml-notification_data-user_for_printing-first_name': 'Patron First Name',
      'xml-notification_data-user_for_printing-last_name': 'Patron Last Name',
      'xml-notification_data-organization_unit-name': 'Library Name'
    },
    toolbarSourceUploads:true,
    defaultTemplateFile, previewIncludeTemplates,
    almaDefaultTemplateFile:'./letters/document-delivery-notification-letter/alma-default.xsl',
    linkTokens: {
      'download-link-local': 'Local/LDAP Download Link',
      'download-link-saml': 'SAML Download Link',
      'download-link-cas': 'CAS Download Link'
    },
    legacyLinkTokens: { 'download-link': 'Download link' },
    readGeneratedToken(node) {
      if (node.localName === 'text' && node.textContent === '(Add Email Here)') return {token:'department-email',emailAddress:''};
      if (node.localName === 'a' && /^mailto:/i.test(node.getAttribute('href') || '')) return {token:'department-email',emailAddress:node.getAttribute('href').slice(7)};
      if (node.localName === 'value-of') {
        const select = node.getAttribute('select');
        const name = Object.entries(miscTokens).find(([,field]) => field.paths[0] === select)?.[0];
        if (name) return {token:name};
      }
      const link = node.localName === 'a' ? node : node.localName === 'if' && node.children.length === 1 && node.firstElementChild.localName === 'a' ? node.firstElementChild : null;
      if (!link || link.textContent.includes('@@')) return null;
      const href = Array.from(link.children).find(child => child.localName === 'attribute' && child.getAttribute('name') === 'href');
      if (!href) return null;
      const path = href.querySelector('*[select]')?.getAttribute('select');
      const method = path?.match(/^notification_data\/download_url_(local|saml|cas)$/)?.[1];
      if (method && node.localName === 'if' && node.getAttribute('test') !== "normalize-space(" + path + ") != ''") return null;
      const display = link.cloneNode(true);Array.from(display.children).filter(child=>child.localName==='attribute').forEach(child=>child.remove());
      const caption = display.textContent.trim();
      if (method) return {token:'download-link-'+method,linkText:caption};
      if (node.localName === 'a' && path === 'notification_data/organization_unit/email/email' && href.textContent.trim() === 'mailto:') return {token:'department-email',emailAddress:''};
      return null;
    },
    describeValue(node, path) {
      const values = {
        terms_of_use:'Terms of Use', download_url_local:'Local / LDAP Download URL',
        download_url_saml:'SAML Download URL', download_url_cas:'CAS Download URL',
        download_url_no_authentication:'Download URL Without Authentication',
        delivery_time:'Delivery Time', loan_period:'Loan Period', patron_cost:'Patron Cost',
        borrowing_document_delivery_max_num_of_views:'Maximum Views', document_delivery_max_num_of_views:'Maximum Views', due_date:'Due Date'
      };
      return values[path.split('/').pop()] || null;
    },
    describeCondition(node) {
      const descriptions = {
        terms_of_use:'Appears only when terms of use are provided.',
        to_see_the_resource:'Appears when a document download URL is available.',
        for_local_users:'Appears when the Local / LDAP download URL is available.',
        for_saml_users:'Appears when the SAML download URL is available.',
        for_cas_users:'Appears when the CAS download URL is available.',
        without_authentication:'Appears when downloading without signing in is allowed and a URL is available.',
        borrowing_terms:'Appears when a delivery time, loan period, or patron cost is provided.',
        deliver_in:'Appears when a delivery time is provided.',
        keep_for:'Appears when a nonzero loan period is provided.',
        price:'Appears when a patron cost is provided.',
        attached_are_the_urls:'Appears when the request includes additional URLs.',
        due_date:'Appears for ebook requests that include a due date.'
      };
      const key = node.textContent?.match(/@@([a-zA-Z0-9_ .-]+)@@/)?.[1];
      return descriptions[key] || null;
    },
    describeSource(node) {
      if (node.localName === 'when' && /borrowing_document_delivery_max_num_of_views/.test(node.getAttribute('test') || '')) return 'Borrowing View Limit';
      if (node.localName === 'when' && /request\/document_delivery_max_num_of_views/.test(node.getAttribute('test') || '')) return 'Request View Limit';
      const descriptions = {
        terms_of_use: 'Terms of Use', to_see_the_resource: 'Download Introduction',
        for_local_users: 'Local / LDAP Download Link', for_saml_users: 'SAML Download Link',
        for_cas_users: 'CAS Download Link', without_authentication: 'Download Without Authentication',
        borrowing_terms: 'Borrowing Terms', deliver_in: 'Delivery Time', keep_for: 'Loan Period',
        price: 'Patron Cost', max_num_of_views: 'Maximum Views',
        attached_are_the_urls: 'Additional URLs', due_date: 'Ebook Due Date'
      };
      const key = node.textContent?.match(/@@([a-zA-Z0-9_ .-]+)@@/)?.[1];
      if (key && descriptions[key]) return descriptions[key];
      if (node.localName === 'for-each' && /url_list/.test(node.getAttribute('select') || '')) return 'Additional URL Links';
      return null;
    },
    renderLinkToken(token, state, displayText) {
      const method = token === 'download-link' ? state.deliverySignIn ?? state.loginMethod : token.replace('download-link-', '');
      if (!signInMethods.includes(method)) return {markup: '', condition: 'false()', dynamic: false};
      const path = `notification_data/download_url_${method}`;
      const label = escapeXml(String(displayText ?? state.downloadLinkText ?? 'View Digital Item').trim());
      return {handlesLinkText:true, markup: `<a><xsl:attribute name="href"><xsl:value-of select="${path}"/></xsl:attribute><xsl:text>${label}</xsl:text></a>`, condition: `normalize-space(${path}) != ''`, dynamic: true};
    }
  });
  const { renderEmailBody } = editor;
  window.letterModules = window.letterModules || {};
  window.letterModules['document-delivery-notification-letter'] = {
    ...editor,
    stateFields: [...editor.stateFields, 'deliverySignIn'],
    get defaultEmailBody() { return editor.defaultEmailBody; },
    getUnchangedTemplate(state) { return selectSignInRows(editor.getUnchangedTemplate(state), state); },
    syncQuestions(state) {
      editor.syncQuestions(state);
      if (state.letterType === 'document-delivery-notification-letter') editor.setEditorContext(state);
    },
    onFieldChange(name, {getValue}) {
      if (name === 'deliverySignIn') editor.setEditorContext({deliverySignIn:getValue(name)});
    },
    definition: {
      code: 'G',
      shortName: 'Document Delivery Notification Letter',
      almaLetter: 'Document Delivery Notification Letter',
      chunks: ['shell', 'real-template-file'],
      templateFile: defaultTemplateFile
    },
    previewSamples: {
      'document-delivery-notification': {
        label: 'Document Delivery Notification',
        file: './letters/document-delivery-notification-letter/sample-document-delivery-notification.xml'
      }
    },
    getAllowedPreviewSamples() {
      return ['document-delivery-notification'];
    },
    validateState(state) {
      if (!signInMethods.includes(state.deliverySignIn ?? state.loginMethod)) {
        return {fields:['deliverySignIn'], message:'Choose the sign-in method your library uses for downloads.'};
      }
      return editor.validateMessage(state);
    },
    applyTemplateReplacements(templateText, state) {
      if (templateText === editor.getUnchangedTemplate(state) || !state.emailBody) return selectSignInRows(templateText, state);
      if (editor.getSessionTemplate() && !editor.isUsingAlmaDefault()) return selectSignInRows(editor.applyEmailBodyToTemplate(templateText, state), state);
      templateText = templateText.replace(/^[ \t]*<xsl:call-template name="senderReceiver"\s*\/>[ \t]*\r?\n(?:[ \t]*<!-- SenderReceiver\.xsl -->[ \t]*\r?\n)?/gm, '');

      if (typeof DOMParser !== 'undefined') return selectSignInRows(editor.applyEmailBodyToTemplate(templateText, state), state);
      const body = /<div class="messageArea">[\s\S]*?(?=\s*<xsl:call-template name="lastFooter")/;
      if (!body.test(templateText)) throw new Error('Email message area was not found.');
      return editor.applyTemplateRegions(templateText.replace(body, () => `<div class="messageArea"><div class="messageBody">${renderEmailBody(state.emailBody, state)}</div></div>`), state);
    },
    buildPreviewSafeXsl(xslText) {
      return xslText
        .replace(/<xsl:include href="[^"]+"\s*\/>\s*/g, '')
        .replace('<xsl:template match="/">', `${previewIncludeTemplates}\n<xsl:template match="/">`);
    }
  };
}());
