// Reusable email UI and safe message compiler. Letter rules are supplied by each caller.
(function registerEmailEditor() {
  function create(options) {
    const { metadataTokens = {}, miscTokens = {}, defaultTemplateFile } = options;
    const linkTokens = {...options.legacyLinkTokens, ...options.linkTokens};
    const barcodeTokens = {
      'barcode-item': {label:'Item Barcode', src:'cid:item_id_barcode.png', alt:'Item Barcode'},
      'barcode-external': {label:'External ID', src:'cid:group_qualifier.png', alt:'group_qualifier'},
      'barcode-internal': {label:'Internal ID', src:'cid:resource_sharing_request_id.png', alt:'Internal ID'}
    };
    const dateTokens = {
      'date-today-usa': {label:"Today's Date (USA numeric)", format:'numerical'},
      'date-today-europe': {label:"Today's Date (European numeric)", format:'numerical-europe'},
      'date-today-readable-usa': {label:"Today's Date (USA readable)", format:'readable'},
      'date-today-readable-europe': {label:"Today's Date (European readable)", format:'readable-europe'}
    };
    function dateTokenCaption(token) {
      const today = new Date();
      const month = String(today.getMonth() + 1).padStart(2, '0');
      const day = String(today.getDate()).padStart(2, '0');
      const year = today.getFullYear();
      const monthName = today.toLocaleString('en-US', {month:'long'});
      const examples = {
        numerical: `USA ${month}/${day}/${year}`,
        'numerical-europe': `European ${day}/${month}/${year}`,
        readable: `USA ${monthName} ${today.getDate()}, ${year}`,
        'readable-europe': `European ${today.getDate()} ${monthName} ${year}`
      };
      return "Today's Date (" + examples[dateTokens[token].format] + ')';
    }
    let defaultEmailBody = options.defaultEmailBody || '[]';
    let sourceTemplate = '';
    let sampleXml = '';
    const sourceFragments = new Map();
    let originalAssets = null;
    let almaDefaultAssets = null;
    let usingAlmaDefault = false;
    let sessionXsl = '';
    let sessionXml = '';
    const unchangedBodies = new Map();
    let availableMetadataKeys = null;
    const configuredRecommendations = options.recommendedMetadata || Object.keys(options.metadataTokens || {});
    const recommendedLabels = ['Title','Author','Journal Title','Year','Publication Date','Volume','Issue','Pages','Chapter Title','Chapter Author','Publisher','Place Of Publication','Edition','Isbn','Issn','Doi','Oclc Number','Material Type'];
    let refreshSourceUi = null;
    let editorContext = {};
    let sampleDocument = null;
    let sampleDocumentText = null;
    let sourceChoiceSubmitted = false;
    let sourceChoiceMount = null;
    let toolbarUploadsPending = 0;
    let toolbarUploadEpoch = 0;
    const sourceQuestionSelector = `[data-email-source-question][data-letter-question="${options.letterId}"]`;
    const editorStepSelector = `[data-email-editor-step="${options.letterId}"]`;

    function syncSourceStep(selectedLetter) {
      const step = sourceChoiceMount?.querySelector(editorStepSelector);
      if (!step) return;
      const active = selectedLetter === options.letterId;
      const ready = options.toolbarSourceUploads || sourceChoiceSubmitted;
      step.hidden = !active || !ready;
      if (options.requireUploadedSources) {
        sourceChoiceMount.querySelector(sourceQuestionSelector).hidden = !active || ready;
      }
      const submit = document.querySelector('#submit-button');
      if (!submit) return;
      if (active) {
        submit.dataset.emailSubmitOwner = options.letterId;
        const setupLabel = options.requireUploadedSources ? 'Open editor' : 'Submit';
        submit.textContent = ready ? (options.beginnerMode ? 'Preview letter' : 'Generate XSL') : setupLabel;
        submit.setAttribute('aria-label', options.beginnerMode ? submit.textContent : ready ? 'Generate customized XSL' : 'Submit source choice');
      } else if (submit.dataset.emailSubmitOwner === options.letterId) {
        delete submit.dataset.emailSubmitOwner;
        submit.textContent = 'Submit';
        submit.setAttribute('aria-label', 'Generate customized XSL');
      }
    }

    function selectedSourceLetter() {
      return sourceChoiceMount?.closest('form')?.elements?.letterType?.value ?? options.letterId;
    }

    function initializeSourceStep(mount) {
      if (!mount.querySelector?.(editorStepSelector)) return;
      sourceChoiceMount = mount;
      const invalidate = () => {
        sourceChoiceSubmitted = false;
        syncSourceStep(selectedSourceLetter());
        mount.dispatchEvent(new Event('letter-setup-changed', {bubbles:true}));
      };
      const changed = event => { if (event.target.closest(sourceQuestionSelector)) invalidate(); };
      mount.addEventListener('input', changed);
      mount.addEventListener('change', changed);
      mount.addEventListener('email-sources-applied', changed);
      syncSourceStep(selectedSourceLetter());
    }

    function handleFormSubmit() {
      if (options.toolbarSourceUploads) return toolbarUploadsPending ? {handled:true,issue:{fields:['emailBody'],message:'Please wait for the file to finish loading.'}} : {handled:false};
      if (!sourceChoiceMount || sourceChoiceSubmitted) return {handled:false};
      const question = sourceChoiceMount.querySelector(sourceQuestionSelector);
      if (Number(question.dataset?.emailFilesPending || 0)) return {handled:true, issue:{fields:['existingXsl','existingXml'], message:'Please wait for the selected files to finish loading.'}};
      const choice = question.querySelector('[data-email-use-sources]').value;
      if (!['yes','no'].includes(choice)) return {handled:true, issue:{fields:['useExistingSources'], message:'Choose whether to use existing XSL and XML.'}};
      if (choice === 'yes') {
        question.querySelector('[data-email-apply-sources]').click();
        const error = question.querySelector('[data-email-source-error]');
        if (!error.hidden) {
          if (options.requireUploadedSources) error.focus();
          else question.querySelector('[data-email-existing-xsl]').focus();
          return {handled:true};
        }
      }
      sourceChoiceSubmitted = true;
      syncSourceStep(options.letterId);
      sourceChoiceMount.querySelector(editorStepSelector).focus({preventScroll:true});
      if (options.requireUploadedSources) sourceChoiceMount.closest('form')?.scrollIntoView({block:'start'});
      return {handled:true};
    }

    function validateMessage(state) {
      if (options.beginnerMode && emailEditor) {
        for (const rule of emailEditor.querySelectorAll('.delivery-condition:not([hidden]) > .email-condition-heading')) {
          const field = rule.querySelector('[data-email-edit-condition-field]');
          const value = rule.querySelector('[data-email-edit-condition-value]');
          const target = !field.value ? field : !value.hidden && !value.value.trim() ? value : null;
          if (!target) continue;
          const message = target === field ? 'Choose a field for this condition.' : 'Enter a value to compare with this field.';
          const error = rule.querySelector('[role="alert"]');
          error.textContent = message;
          error.hidden = false;
          return {fields:['incompleteCondition'], message};
        }
      }
      return hasBodyContent(parseBody(state.emailBody)) ? null : {fields:['emailBody'], message:'Enter the text of your email message.'};
    }

    const escapeXml = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
    const escapeText = value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const escapeAttribute = value => escapeText(value).replace(/"/g, '&quot;');
    function sourceSignature(node) {
      return JSON.stringify(node, function(key, value) { return key === 'style' ? serializeTextStyle(value, this.tag) || undefined : value; });
    }
  const tokenLabels = {
    ...Object.fromEntries(Object.entries(metadataTokens).map(([key, value]) => [key, value.label])),
    ...Object.fromEntries(Object.entries(miscTokens).map(([key, value]) => [key, `(${value.label})`])),
    'department-email': 'Email', 'custom-link': 'Link', 'alma-logo': 'Logo', 'hosted-image': 'Image',
    'shipping-label': 'Shipping Label', 'return-label': 'Return Label', ...linkTokens,
    ...Object.fromEntries(Object.entries(barcodeTokens).map(([key, value]) => [key, value.label])),
    ...Object.fromEntries(Object.entries(dateTokens).map(([key, value]) => [key, value.label]))
  };
  const allowedTags = new Set(['p', 'div', 'br', 'strong', 'em', 'u', 's', 'sup', 'sub', 'span', 'ul', 'ol', 'li', 'a', 'table', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th', 'html', 'body']);
  const previewDocumentTags = new Set(['b','i','font','center','h1','h2','h3','h4','h5','h6','hr','pre','blockquote','dl','dt','dd','caption','colgroup','col','section','article','header','footer','main','address','small','big','code','q','cite','abbr','img']);
  const fontSizes = { 1: '10px', 2: '13px', 3: '16px', 4: '18px', 5: '24px', 6: '32px', 7: '48px' };
  const colorPaletteGroups = [
    { label: 'Theme colors', colors: ['#003e7e', '#f78d1e', '#8050bd', '#007c83', '#31704f', '#b3422f', '#fff176', '#e9f1fa'] },
    { label: 'Neutrals', colors: ['#000000', '#242424', '#46505a', '#687582', '#909aa4', '#bdc6cf', '#e2e7ec', '#ffffff'] },
    { label: 'Color families', colors: [
      '#fbe4e4', '#fff0de', '#fff6cc', '#e7f3df', '#dff4ef', '#e2efff', '#eee5fa', '#fbe3ef',
      '#f3b7b7', '#ffd0a0', '#f5df85', '#bbdca4', '#a6dcd0', '#b2d2fa', '#d0b5ed', '#efb3ce',
      '#e77c7c', '#f5ab62', '#d9b849', '#86bb68', '#64baac', '#77a9e8', '#ab86d3', '#d681ad',
      '#c84444', '#dc7b26', '#a8891e', '#50873c', '#258a7b', '#3f7dbb', '#7956a5', '#b34e84',
      '#7f242a', '#8e4518', '#695310', '#2d582c', '#15594f', '#224c78', '#4b326f', '#732b56'
    ] }
  ];
  const colorPalette = colorPaletteGroups.flatMap(group => group.colors);
  const blockTags = new Set(['p', 'div', 'ul', 'ol', 'li', 'td', 'th']);

  function normalizeColor(value) {
    const color = String(value || '').trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(color)) return color;
    if (/^#[0-9a-f]{3}$/.test(color)) return '#' + [...color.slice(1)].map(digit => digit + digit).join('');
    const rgb = color.match(/^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/);
    if (rgb && rgb.slice(1).every(channel => Number(channel) <= 255)) {
      return '#' + rgb.slice(1).map(channel => Number(channel).toString(16).padStart(2, '0')).join('');
    }
    return '';
  }

  function sanitizeTextStyle(value, tag) {
    const style = value && typeof value === 'object' ? value : {};
    const safe = {};
    if (['table', 'td', 'th'].includes(tag)) {
      safe.border = value?.border === 'none' || value?.border === '0px none rgb(0, 0, 0)' ? 'none' : '1px solid #687582';
      if (tag === 'table') { safe.width = '100%'; safe.borderCollapse = 'collapse'; }
      else { safe.padding = /^(?:[0-3]?\d|40)px$/.test(style.padding || '') ? style.padding : '8px'; safe.verticalAlign = 'top'; }
    }
    if (blockTags.has(tag) && ['left', 'center', 'right', 'justify'].includes(style.textAlign)) safe.textAlign = style.textAlign;
    const color = normalizeColor(style.color);
    if (color) safe.color = color;
    const background = normalizeColor(style.backgroundColor);
    if (background) safe.backgroundColor = background;
    else if (style.backgroundColor === 'transparent' || style.backgroundColor === 'rgba(0, 0, 0, 0)') safe.backgroundColor = 'transparent';
    if (Object.values(fontSizes).includes(style.fontSize)) safe.fontSize = style.fontSize;
    return safe;
  }

  function serializeTextStyle(value, tag) {
    const properties = { textAlign: 'text-align', color: 'color', backgroundColor: 'background-color', fontSize: 'font-size', border: 'border', width: 'width', borderCollapse: 'border-collapse', padding: 'padding', verticalAlign: 'vertical-align' };
    return Object.entries(sanitizeTextStyle(value, tag)).map(([key, entry]) => `${properties[key]}:${entry};`).join('');
  }
  let resetEditor = null;
  let emailEditor = null;

  const xslNamespace = 'http://www.w3.org/1999/XSL/Transform';
  const readable = name => name.replace(/[_-]/g, ' ').replace(/\b\w/g, char => char.toUpperCase());

  function isAlmaLabel(value) {
    return typeof value === 'string' && /^[a-zA-Z0-9_ .-]+$/.test(value);
  }

  function splitAlmaLabels(text) {
    const nodes = [];
    let offset = 0;
    for (const match of String(text).matchAll(/@@([a-zA-Z0-9_ .-]+)@@/g)) {
      if (match.index > offset) nodes.push({text: text.slice(offset, match.index)});
      nodes.push({label: match[1]});
      offset = match.index + match[0].length;
    }
    if (offset < text.length) nodes.push({text: text.slice(offset)});
    return nodes;
  }

  function almaLabelCaption(label) {
    const words = label.replace(/([a-z])([A-Z])/g, '$1 $2');
    return readable(words.toLowerCase()).trim().replace(/\s+/g, ' ') + ' Label';
  }

  function discoverFields(xmlText, includeContainers = false) {
    const xml = new DOMParser().parseFromString(xmlText, 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('The selected letter sample XML could not be read.');
    const fields = {};
    function visit(element, path) {
      const current = path ? path + '/' + element.nodeName : element.nodeName;
      if (!element.children.length || includeContainers) {
        const key = 'xml-' + current.replace(/[^a-zA-Z0-9_-]/g, '-');
        fields[key] = {label: readable(element.localName), paths: [current]};
      }
      for (const child of element.children) visit(child, current);
    }
    visit(xml.documentElement, '');
    return fields;
  }

  function sourceCaption(node) {
    const custom = options.describeSource?.(node);
    if (custom) return 'Condition: ' + custom;
    const text = String(node.textContent || node.nodeValue || '').trim().replace(/\s+/g, ' ');
    const label = text.match(/@@([a-zA-Z0-9_ .-]+)@@/)?.[1];
    const select = node.getAttribute?.('select') || '';
    const description = label ? readable(label.toLowerCase())
      : select ? readable(select.split('/').filter(Boolean).pop() || 'Items')
      : text ? readable(text).slice(0, 90)
      : node.localName === 'for-each' ? 'Repeated Items' : 'Letter Section';
    return 'Condition: ' + description;
  }

  function conditionSummary(node) {
    if (node.localName === 'choose') return 'Uses the first matching option below.';
    if (node.localName === 'when') return 'Used when this option matches before the other options.';
    if (node.localName === 'otherwise') return 'Used when none of the earlier options match.';
    if (node.localName === 'for-each') return 'Repeated for each item supplied by the request.';
    return options.describeCondition?.(node) || 'Appears only when its rule is met.';
  }

  function sampleValue(paths) {
    if (!sampleXml) return '';
    if (sampleDocumentText !== sampleXml) {
      sampleDocument = new DOMParser().parseFromString(sampleXml, 'application/xml');
      sampleDocumentText = sampleXml;
    }
    for (const path of paths?.length ? [fieldPath({paths})] : []) {
      try {
        const value = sampleDocument.evaluate('string(' + path + ')', sampleDocument, null, 2, null).stringValue.trim();
        if (value) return value;
      } catch (_) { /* A relative expression may need a repeated item's context. */ }
    }
    return '';
  }

  function editableRoot(xml) {
    const root = Array.from(xml.getElementsByTagNameNS(xslNamespace,'template')).find(node => node.getAttribute('match') === '/');
    if (root && root.querySelectorAll('.messageBody').length > 1) return root;
    return xml.querySelector('.messageBody') || xml.querySelector('.messageArea') || xml.querySelector('body');
  }

  function importDefaultBody(xslText) {
    const xml = new DOMParser().parseFromString(xslText, 'application/xml');
    if (xml.querySelector('parsererror')) throw new Error('The selected letter default XSL could not be read.');
    const body = editableRoot(xml);
    if (!body) throw new Error('No editable message area was found in the selected letter XSL.');
    sourceFragments.clear();
    function describeValue(node) {
      const select = (node.getAttribute('select') || '').trim();
      if (/^(['"])[\s\S]*\1$/.test(select)) return null;
      let path = select;
      if (/^\$[\w.-]+$/.test(select)) {
        const variable = Array.from(xml.getElementsByTagNameNS(xslNamespace, 'variable')).find(item=>item.getAttribute('name') === select.slice(1));
        path = variable?.getAttribute('select') || select;
      }
      const custom = options.describeValue?.(node, path);
      const normalized = path.replace(/^\//, '');
      const field = Object.values({...metadataTokens, ...miscTokens}).find(field=>field.paths.some(candidate=>candidate.replace(/^\//, '') === normalized));
      let label = custom || field?.label;
      if (!label && path === '.') {
        let ancestor = node.parentElement;
        while (ancestor && !(ancestor.namespaceURI === xslNamespace && ancestor.localName === 'for-each')) ancestor = ancestor.parentElement;
        label = /url_list/.test(ancestor?.getAttribute('select') || '') ? 'URL' : 'Current Item';
      }
      if (!label) label = readable((path.split('/').pop() || 'Value').replace(/^\$/, ''));
      return {metadata: label, path};
    }
    function sourceDetails(parent) {
      const details = [];
      function visit(node) {
        if (node.nodeType === 3) {
          details.push(...splitAlmaLabels(node.nodeValue).filter(part=>part.label));
        } else if (node.nodeType === 1) {
          if (node.namespaceURI === xslNamespace && node.localName === 'value-of') {
            const value = describeValue(node);
            if (value) details.push(value);
          } else for (const child of node.childNodes) visit(child);
        }
      }
      visit(parent);
      return details;
    }
    function preserve(node) {
      const key = 'source-' + sourceFragments.size;
      const value = node.namespaceURI === xslNamespace && node.localName === 'value-of' ? describeValue(node) : null;
      const link = node.localName === 'a' ? node.cloneNode(true) : null;
      if (link) for (const attribute of Array.from(link.getElementsByTagNameNS(xslNamespace,'attribute'))) attribute.remove();
      const linkText = link ? link.textContent.replace(/@@([a-zA-Z0-9_ .-]+)@@/g,(_,key)=>readable(key.toLowerCase())).replace(/\s+/g,' ').trim() || 'URL' : '';
      const kind = value ? 'metadata' : node.localName === 'a' ? 'link' : 'template';
      const caption = node.localName === 'call-template' ? 'Template: ' + readable(node.getAttribute('name') || '')
        : node.localName === 'variable' ? 'Variable: ' + readable(node.getAttribute('name') || '')
        : node.localName === 'img' ? 'Image: ' + (node.getAttribute('alt') || node.getAttribute('src') || 'Image')
        : node.localName === 'element' ? options.describeSource?.(node) || (node.getAttribute('name') === 'a' ? 'Link' : 'Template: ' + readable(node.getAttribute('name') || node.localName))
        : 'Template: ' + readable(node.localName);
      const regionCall=node.localName==='call-template' && /^(head|header|letterHeader|lastFooter|footer|letterFooter|generalStyle|bodyStyleCss)$/.test(node.getAttribute('name'));
      sourceFragments.set(key, {linkText,markup: new XMLSerializer().serializeToString(node), label: value?.metadata || caption, path:value?.path, kind, hidden:regionCall || ['attribute','head','style'].includes(node.localName), details: value ? [] : sourceDetails(node)});
      return {source: key};
    }
    function sourceField(path) {
      if (!path || !/^(?:\$[\w.-]+|\/?[\w.-]+)(?:\[\d+\])?(?:\/[\w.-]+(?:\[\d+\])?)*$/.test(path)) return null;
      const existing = Object.entries(metadataTokens).find(([,field])=>field.paths.some(candidate=>candidate.replace(/^\//,'') === path.replace(/^\//,'')))?.[0];
      if (existing) return existing;
      const key = (path.startsWith('$') ? 'xsl-' : 'xml-') + path.replace(/^\//,'').replace(/[^a-zA-Z0-9_-]/g,'-');
      metadataTokens[key] = {label:options.describeValue?.(null,path) || (path==='.'?'Current Item':/url_list\/string$/.test(path) ? 'Additional URL' : readable(path.split('/').pop().replace(/^\$/,'')) + (path.startsWith('$') ? ' (XSL variable)' : '')),paths:[path]};
      tokenLabels[key] = metadataTokens[key].label;
      return key;
    }
    const asValue=expression=>parseBubbleComparison('boolean('+expression+')',sourceField)?.comparison.left;
    function originalTool(node,model){
      const key='tool-'+sourceFragments.size;sourceFragments.set(key,{kind:'editable-tool-original',model,markup:new XMLSerializer().serializeToString(node),signature:toolSignature(model)});return {...model,originalTool:key};
    }
    function imageValue(src){
      const args=[];let index=0;for(const match of src.matchAll(/\{([^{}]+)\}/g)){
        if(match.index>index)args.push({text:src.slice(index,match.index)});const value=asValue(match[1]);if(!value)return null;args.push(value);index=match.index+match[0].length;
      }
      if(index<src.length)args.push({text:src.slice(index)});return args.length===1?args[0]:args.length?{call:'concat',args}:{text:src};
    }
    function ruleBinding(name,context) {
      for(let anchor=context;anchor?.parentNode;anchor=anchor.parentNode){
        for(let sibling=anchor.previousSibling;sibling;sibling=sibling.previousSibling)
          if(sibling.namespaceURI===xslNamespace && ['variable','param'].includes(sibling.localName) && sibling.getAttribute('name')===name)return sibling;
      }
      return Array.from(xml.documentElement.children).find(node=>node.namespaceURI===xslNamespace && ['variable','param'].includes(node.localName) && node.getAttribute('name')===name);
    }
    function parseSourceRule(input, depth = 0, context = null) {
      if (depth > 30) return {expression:String(input).trim()};
      let text = input.trim();
      function split(operator) {
        let level=0, quote='', start=0; const parts=[];
        for (let i=0;i<text.length;i++) {
          const char=text[i];
          if (quote) { if (char===quote) quote=''; continue; }
          if (char==="'" || char==='"') { quote=char; continue; }
          if (char==='(') level++; else if (char===')') level--;
          if (level===0 && text.slice(i,i+operator.length)===operator && /\s/.test(text[i-1] || '') && /\s/.test(text[i+operator.length] || '')) {parts.push(text.slice(start,i)); start=i+operator.length; i=start-1;}
        }
        if (!parts.length) return null;
        parts.push(text.slice(start)); return parts;
      }
      // Peel only parentheses enclosing the entire expression.
      while (text.startsWith('(') && text.endsWith(')')) {
        let level=0, quote='', encloses=true;
        for (let i=0;i<text.length;i++) {const c=text[i]; if(quote){if(c===quote)quote='';continue;} if(c==="'"||c==='"'){quote=c;continue;} if(c==='(')level++;else if(c===')')level--;if(level===0&&i<text.length-1){encloses=false;break;}}
        if (!encloses) break; text=text.slice(1,-1).trim();
      }
      for (const join of ['or','and']) {const parts=split(join);if(parts){const children=parts.map(part=>parseSourceRule(part,depth+1,context));return children.every(Boolean)?{join,children}:null;}}
      if (text.startsWith('not(') && text.endsWith(')')) return {not:parseSourceRule(text.slice(4,-1),depth+1,context)};
      if(/^\$[\w.-]+$/.test(text) && context){
        const binding=ruleBinding(text.slice(1),context),select=binding?.getAttribute('select') || '';
        if(!/^\s*['"]/.test(select) && /\s(?:and|or)\s|^(?:contains|starts-with|not|boolean)\(|[=!<>]/.test(select))return parseSourceRule(select,depth+1,binding);
      }
      const normalized = text.match(/^normalize-space\(([^()]+)\)\s*(!=|=)\s*(['"])(.*?)\3$/);
      if (normalized) {const field=sourceField(normalized[1].trim());if(field)return {field,operator:normalized[4]===''?(normalized[2]==='!='?'notEmpty':'empty'):(normalized[2]==='!='?'notEquals':'equals'),value:normalized[4]};}
      const textFunction = text.match(/^(contains|starts-with)\(\s*(?:normalize-space\(([^()]+)\)|([\w$./\[\]:-]+))\s*,\s*(['"])(.*?)\4\s*\)$/);
      if (textFunction) {const field=sourceField((textFunction[2] || textFunction[3]).trim());if(field)return {field,operator:textFunction[1]==='contains'?'contains':'startsWith',value:textFunction[5],raw:!textFunction[2]};}
      const match=text.match(/^([\w$./\[\]:-]+)\s*(!=|>=|<=|=|>|<)\s*(?:'([^']*)'|"([^"]*)"|(-?\d+(?:\.\d+)?))$/);
      if (match) {
        const field=sourceField(match[1]); if(!field)return null;
        const value=match[3]??match[4]??match[5];
        const operator=({'>':'greater','<':'less','>=':'greaterOrEqual','<=':'lessOrEqual'})[match[2]] || (match[5]!==undefined?(match[2]==='='?'numericEquals':'numericNotEquals'):(match[2]==='='?'equalsExactly':'notEqualsExactly'));
        return {field,operator,value};
      }
      const field=sourceField(text);
      return field?{field,operator:text.startsWith('$')?'booleanTrue':'exists',value:''}:parseBubbleComparison(text,sourceField,name=>ruleBinding(name,context)?.getAttribute('select')) || {expression:text};
    }
    function editableSourceCondition(node) {
      if (!['if','when'].includes(node.localName)) return null;
      return parseSourceRule(node.getAttribute('test') || '',0,node);
    }
    function section(node, border, padding) {
      const key = 'source-' + sourceFragments.size;
      const opening = new XMLSerializer().serializeToString(node.cloneNode(false)).replace(/\s*\/>$/, '>');
      sourceFragments.set(key, {kind:'section', sectionTag:node.localName,
        markup:new XMLSerializer().serializeToString(node), opening, closing:'</' + node.nodeName + '>',
        label:sourceCaption(node), summary:conditionSummary(node), editableCondition:editableSourceCondition(node), repeatField:node.localName === 'for-each' ? sourceField(node.getAttribute('select') || '') : null, rule:node.getAttribute('test') || node.getAttribute('select') || ''});
      return {section:key, children:convert(node, border, padding)};
    }
    function convert(parent, inheritedBorder, inheritedPadding) {
      return Array.from(parent.childNodes).flatMap(node => {
        if (node.nodeType === 3) return !node.nodeValue.trim() && /[\r\n]/.test(node.nodeValue) ? [] : splitAlmaLabels(node.nodeValue);
        if (node.nodeType !== 1) return [];
        const generated = options.readGeneratedToken?.(node);
        if (generated) return [generated];
        if (node.namespaceURI === xslNamespace) {
          if (node.localName === 'text') return splitAlmaLabels(node.textContent);
          if (node.localName === 'param') return [];
          if (node.localName === 'value-of') {
            const literal = (node.getAttribute('select') || '').trim().match(/^(?:'([^']*)'|"([^"]*)")$/);
            if (literal) return splitAlmaLabels(literal[1] ?? literal[2]);
            const value=asValue(node.getAttribute('select') || '');if(value && !value.field)return [originalTool(node,{computed:{value}})];
          }
          if (['if','choose','when','otherwise','for-each'].includes(node.localName)) return [section(node, inheritedBorder, inheritedPadding)];
          if (node.localName === 'call-template' && ['head','header','letterHeader','lastFooter','footer','letterFooter','generalStyle','bodyStyleCss'].includes(node.getAttribute('name'))) return body.localName==='template' ? [preserve(node)] : [];
          if(node.localName==='call-template'){
            const args=Array.from(node.children).filter(child=>child.localName==='with-param').map(child=>({name:child.getAttribute('name'),value:asValue(child.getAttribute('select') || '') || (!child.children.length?{text:child.textContent}:null)}));
            if(args.every(arg=>arg.value))return [originalTool(node,{blockCall:{name:node.getAttribute('name'),args}})];
          }
          if(node.localName==='variable'){
            const select=node.getAttribute('select'),name=node.getAttribute('name');
            let value=select?asValue(select):null;
            if(select && !value){const predicate=parseSourceRule(select,0,node);if(predicate && !JSON.stringify(predicate).includes('"expression"'))value={predicate};}
            if(!select || value)return [originalTool(node,{helper:{name,mode:select?'value':'content',value:value || {text:''}},children:select?[]:convert(node,inheritedBorder,inheritedPadding)})];
          }
          return [preserve(node)];
        }
        if(node.localName==='img'){
          if(Array.from(node.children).some(child=>child.namespaceURI!==xslNamespace || child.localName!=='attribute' || child.getAttribute('name')!=='src'))return [preserve(node)];
          const srcAttribute=Array.from(node.children).find(child=>child.namespaceURI===xslNamespace && child.localName==='attribute' && child.getAttribute('name')==='src');
          const value=srcAttribute?(srcAttribute.children.length===1 && srcAttribute.firstElementChild.localName==='value-of'?asValue(srcAttribute.firstElementChild.getAttribute('select')):null):imageValue(node.getAttribute('src') || '');
          const attributes=Object.fromEntries(Array.from(node.attributes).filter(attr=>['alt','class','style','width','height'].includes(attr.name)).map(attr=>[attr.name,attr.value]));
          const attributeValues={};for(const [name,text] of Object.entries(attributes))if(text.includes('{'))attributeValues[name]=imageValue(text);
          if(value && Object.values(attributeValues).every(Boolean))return [originalTool(node,{dynamicImage:{value,attributes,...(Object.keys(attributeValues).length?{attributeValues}:{})}})];
        }
        const tag = ({b:'strong',i:'em',font:'span',center:'div'})[node.localName] || node.localName;
        if (!allowedTags.has(tag)) return [preserve(node)];
        if (node.localName === 'a' && (Array.from(node.children).some(child => child.namespaceURI === xslNamespace && child.localName === 'attribute') || Array.from(node.attributes).some(attribute => /[{}]/.test(attribute.value)))) return [preserve(node)];
        const probe = document.createElement(tag);
        probe.setAttribute('style', node.getAttribute('style') || '');
        const style = sanitizeTextStyle({textAlign: probe.style.textAlign || (node.localName==='center'?'center':''), color: probe.style.color || node.getAttribute('color'), backgroundColor: probe.style.backgroundColor, fontSize: probe.style.fontSize || (node.localName==='font'?fontSizes[node.getAttribute('size')] : ''),
          border: node.getAttribute('border') === '0' || probe.style.borderStyle === 'none' ? 'none' : probe.style.border || inheritedBorder, padding: probe.style.padding || inheritedPadding}, tag);
        const key = 'source-' + sourceFragments.size;
        const original = {kind:'element',markup:new XMLSerializer().serializeToString(node),opening:new XMLSerializer().serializeToString(node.cloneNode(false)).replace(/\s*\/>$/, '>'),style,tag:node.localName};
        sourceFragments.set(key, original);
        const imported = {tag, originalElement:key, ...(node.localName === 'table' && (style.border === 'none' || Array.from(node.getElementsByTagNameNS(xslNamespace, '*')).some(child=>['if','choose','for-each'].includes(child.localName))) ? {layout:true} : {}), ...(node.localName === 'a' ? {href: safeLink(node.getAttribute('href'))} : {}), style, children: convert(node, style.border || inheritedBorder, node.hasAttribute('cellpadding') ? node.getAttribute('cellpadding') + 'px' : inheritedPadding)};
        original.signature = sourceSignature(imported);
        return [imported];
      });
    }
    const imported=convert(body);
    for(const template of Array.from(xml.documentElement.children).filter(node=>node.namespaceURI===xslNamespace && node.localName==='template' && node.hasAttribute('name'))){
      const parameters=Array.from(template.children).filter(node=>node.namespaceURI===xslNamespace && node.localName==='param').map(node=>({name:node.getAttribute('name'),...(node.hasAttribute('select')?{defaultValue:asValue(node.getAttribute('select')) || {text:''}}:{})}));
      parameters.forEach(parameter=>sourceField('$'+parameter.name));
      const model=originalTool(template,{block:{name:template.getAttribute('name'),parameters},children:convert(template)});
      sourceFragments.set('block-definition:'+template.getAttribute('name'),{kind:'block-definition',model});
    }
    return JSON.stringify(imported);
  }

  async function prepareEditorAssets({loadText, templateFile = defaultTemplateFile, sampleFile}) {
    if (!templateFile || !sampleFile) throw new Error('An email letter needs its own default XSL and sample XML.');
    [sourceTemplate, sampleXml] = await Promise.all([loadText(templateFile), loadText(sampleFile)]);
    const available = options.requireUploadedSources ? {} : discoverFields(sampleXml);
    Object.assign(metadataTokens, options.requireUploadedSources ? {} : discoverFields(sampleXml,true));
    availableMetadataKeys = Object.keys(available);
    for (const [key, field] of Object.entries(metadataTokens)) tokenLabels[key] = field.label;
    if (!Object.hasOwn(options, 'defaultEmailBody')) defaultEmailBody = importDefaultBody(sourceTemplate);
    if (!Object.hasOwn(options, 'defaultEmailBody')) unchangedBodies.set(sourceTemplate, new Set([defaultEmailBody]));
    // A guided starter may differ from the file it came from. Only the original
    // body may use the fast path that exports the source stylesheet verbatim.
    if (options.prepareStarter) defaultEmailBody = JSON.stringify(options.prepareStarter(parseBody(defaultEmailBody)));
    originalAssets = {xsl: sourceTemplate, xml: sampleXml, body: defaultEmailBody, metadata: {...metadataTokens}, xmlKeys: availableMetadataKeys, fragments: new Map(sourceFragments)};
    const almaXsl=options.almaDefaultTemplateFile ? await loadText(options.almaDefaultTemplateFile) : sourceTemplate;
    const almaBody=almaXsl===sourceTemplate && !Object.hasOwn(options,'defaultEmailBody') ? defaultEmailBody : importDefaultBody(almaXsl);
    almaDefaultAssets={xsl:almaXsl,body:almaBody,metadata:{...metadataTokens},fragments:new Map(sourceFragments)};
    if (options.requireUploadedSources) almaDefaultAssets = null;
    if (!unchangedBodies.has(almaXsl)) unchangedBodies.set(almaXsl, new Set([almaBody]));
    sourceFragments.clear();originalAssets.fragments.forEach((value,key)=>sourceFragments.set(key,value));
    Object.keys(metadataTokens).forEach(key=>delete metadataTokens[key]);Object.assign(metadataTokens,originalAssets.metadata);


  }

  function applySessionSources(xsl, xml, {restoreDefaults = false, preserveBody = false} = {}) {
    if (options.requireUploadedSources && !restoreDefaults && (!String(xsl || '').trim() || !String(xml || '').trim())) throw new Error('Upload or paste both XSL and XML before opening the editor.');
    if (!originalAssets) throw new Error('The letter defaults are not ready yet.');
    const nextXsl = String(xsl || '').trim();
    const xslChanged = sessionXsl !== nextXsl;
    const nextXml = String(xml || '').trim();
    const resolvedXsl = nextXsl || originalAssets.xsl;
    const resolvedXml = nextXml || originalAssets.xml;
    const parsed = new DOMParser().parseFromString(resolvedXsl, 'application/xml');
    if (parsed.querySelector('parsererror') || parsed.documentElement.namespaceURI !== xslNamespace || !['stylesheet','transform'].includes(parsed.documentElement.localName)) throw new Error('Enter a valid XSL stylesheet. Your current sources have not changed.');
    const fields = discoverFields(resolvedXml);
    if (!fields || !Object.keys(fields).length) throw new Error('Enter valid sample XML. Your current sources have not changed.');
    const previousFragments = new Map(sourceFragments);
    let body, importedBody;
    preserveBody = preserveBody && !xslChanged;
    try {
      importedBody = preserveBody ? defaultEmailBody : nextXsl ? importDefaultBody(resolvedXsl) : originalAssets.body;
      body = !preserveBody && nextXsl && options.prepareUpload
        ? JSON.stringify(options.prepareUpload(parseBody(importedBody))) : importedBody;
    }
    catch (error) { sourceFragments.clear(); previousFragments.forEach((value,key) => sourceFragments.set(key,value)); throw error; }
    if (!nextXsl && !preserveBody) { sourceFragments.clear(); originalAssets.fragments.forEach((value,key) => sourceFragments.set(key,value)); }
    const ruleFields={};
    function retainRuleFields(tree) {
      if (!tree || typeof tree !== 'object') return;
      const key = tree.field || tree.token;
      if (key && metadataTokens[key]) ruleFields[key] = metadataTokens[key];
      for (const value of Object.values(tree)) retainRuleFields(value);
    }
    for(const fragment of sourceFragments.values()){retainRuleFields(fragment.editableCondition);retainRuleFields(fragment.model);if(fragment.repeatField)ruleFields[fragment.repeatField]=metadataTokens[fragment.repeatField];}
    // A replacement sample can omit a field that the user already inserted.
    if (preserveBody && options.requireUploadedSources && emailEditor) {
      retainRuleFields(parseBody(emailEditor.closest('fieldset').querySelector('[name="emailBody"]').value));
    }
    // Commit both documents together only after both have been validated.
    sessionXsl = nextXsl;
    usingAlmaDefault=false;
    sessionXml = nextXml;
    sourceTemplate = resolvedXsl;
    sampleXml = resolvedXml;
    defaultEmailBody = body;
    if (!unchangedBodies.has(sourceTemplate)) unchangedBodies.set(sourceTemplate, new Set([importedBody]));
    if (!nextXml || options.requireUploadedSources) Object.keys(metadataTokens).forEach(key => { delete metadataTokens[key]; });
    Object.assign(metadataTokens, originalAssets.metadata, nextXml ? discoverFields(resolvedXml,true) : {}, ruleFields);
    availableMetadataKeys = nextXml ? Object.keys(fields) : originalAssets.xmlKeys;
    for (const [key, field] of Object.entries(metadataTokens)) tokenLabels[key] = field.label;
    if (options.requireUploadedSources) almaDefaultAssets = restoreDefaults ? null : {xsl:sourceTemplate, body:defaultEmailBody, metadata:{...metadataTokens}, fragments:new Map(sourceFragments)};
    refreshSourceUi?.({replaceBody: !preserveBody && (Boolean(nextXsl) || !nextXml || xslChanged)});
  }

  function sourceQuestions() {
    if (options.toolbarSourceUploads) return '';
    if (options.requireUploadedSources) return `<div class="field field-wide email-source-question" data-letter-question="${options.letterId}" data-email-source-question>
      <div class="email-source-heading">
        <h2>Open your Alma letter</h2>
        <button type="button" data-email-cancel-sources hidden>Cancel changes</button>
      </div>
      <p>Choose a file or paste the contents for each part. Both stay in your browser.</p>
      <p data-email-replace-hint hidden>Changing the XSL replaces your message. Changing only the XML keeps your edits.</p>
      <select name="useExistingSources" data-email-use-sources hidden aria-label="Use uploaded sources" aria-expanded="true"><option value="yes" selected>Yes</option></select>
      <div class="email-source-inputs" data-email-source-inputs>
        <div class="email-source-part">
          <label class="field"><span>Letter template (XSL)</span><input type="file" data-email-source-file="xsl" accept=".xsl,.xslt,.xml,.txt" aria-label="Upload XSL file"></label>
          <textarea name="existingXsl" data-email-existing-xsl required spellcheck="false" rows="7" aria-label="XSL" placeholder="Or paste your XSL here"></textarea>
        </div>
        <div class="email-source-part">
          <label class="field"><span>Sample data (XML)</span><input type="file" data-email-source-file="xml" accept=".xml,.txt" aria-label="Upload XML file"></label>
          <textarea name="existingXml" data-email-existing-xml required spellcheck="false" rows="7" aria-label="XML" placeholder="Or paste your XML here"></textarea>
        </div>
        <button type="button" data-email-apply-sources hidden>Apply sources</button>
      </div>
      <p data-email-source-status role="status" hidden></p>
      <p data-email-source-error role="alert" tabindex="-1" hidden></p>
    </div>`;
    return `<div class="field field-wide email-source-question" data-letter-question="${options.letterId}" data-email-source-question>
      <label class="field">
        <span>Do you want to use existing XSL and XML?</span>
        <select name="useExistingSources" data-email-use-sources required aria-expanded="false" aria-controls="${options.letterId}--source-inputs" aria-label="Do you want to use existing XSL and XML?"><option value="no" selected>No</option><option value="yes">Yes</option></select>
      </label>
      <div class="email-source-inputs" id="${options.letterId}--source-inputs" data-email-source-inputs hidden>
        <p>Paste either source or both. A blank box uses the default for this letter. Applying XSL replaces the message in the editor. These sources are used only in this browser session.</p>
        <label class="field"><span>Existing XSL</span><textarea name="existingXsl" data-email-existing-xsl spellcheck="false" rows="9" aria-label="Existing XSL"></textarea></label>
        <label class="field"><span>Existing XML</span><textarea name="existingXml" data-email-existing-xml spellcheck="false" rows="9" aria-label="Existing XML"></textarea></label>
        <button type="button" class="button secondary" data-email-apply-sources>Apply sources</button>
      </div>
      <p data-email-source-status role="status" hidden>Using the default XSL and XML for this letter.</p>
      <p data-email-source-error role="alert" hidden></p>
    </div>`;
  }

  function recommendedMetadata() {
    if (configuredRecommendations.length) return configuredRecommendations;
    const seen = new Set();
    return (availableMetadataKeys || Object.keys(metadataTokens)).filter(key => {
      const label = metadataTokens[key].label;
      if (!recommendedLabels.includes(label) || seen.has(label)) return false;
      seen.add(label); return true;
    });
  }

  function metadataKeys(){return Array.from(new Set([...(availableMetadataKeys || Object.keys(metadataTokens)),...Object.keys(metadataTokens).filter(key=>metadataTokens[key].userHelper)]));}
  function fieldCaption(key) {
    return options.fieldNames?.[key] || metadataTokens[key]?.label || tokenLabels[key];
  }
  function beginnerFields(keys) {
    const remaining = new Map(keys.map(key => [metadataTokens[key].paths[0], key]));
    const frequent = [];
    for (const key of [...Object.keys(options.fieldNames || {}), ...configuredRecommendations]) {
      if (metadataTokens[key] && remaining.delete(fieldPath(metadataTokens[key]))) frequent.push(key);
    }
    const others = [...remaining.values()].sort((a,b) => fieldCaption(a).localeCompare(fieldCaption(b)));
    return {frequent, others};
  }
  function beginnerFieldOptions() {
    const {frequent, others} = beginnerFields(metadataKeys());
    function optgroup(title, keys, includeSource) {
      if (!keys.length) return '';
      const rows = keys.map(key => {
        const parent = metadataTokens[key].paths[0].split('/').at(-2);
        const context = includeSource && parent && parent !== 'notification_data' ? ' · ' + readable(parent) : '';
        return '<option value="' + escapeAttribute(key) + '">' + escapeText(fieldCaption(key) + context) + '</option>';
      });
      return '<optgroup label="' + title + '">' + rows.join('') + '</optgroup>';
    }
    return '<option value="">Choose a field</option>' + optgroup('Frequently used', frequent, false) + optgroup('Other fields', others, true);
  }
  function matchingMetadata(query = '', keys = metadataKeys()) {
    const matchesQuery = key => (fieldCaption(key) + ' ' + metadataTokens[key].paths.join(' ')).toLowerCase().includes(query.toLowerCase());
    if (options.beginnerMode) {
      const {frequent, others} = beginnerFields(keys);
      return [...frequent, ...others].filter(matchesQuery);
    }
    const matches = keys.filter(matchesQuery);
    matches.sort((left,right) => (metadataTokens[left].label + metadataTokens[left].paths[0]).localeCompare(metadataTokens[right].label + metadataTokens[right].paths[0]));
    return matches;
  }

  function metadataOptions(query = '', keys = metadataKeys()) {
    const matches = matchingMetadata(query, keys);
    return '<option value="">' + (matches.length ? 'Select a variable' : 'No matching variables') + '</option>' + matches.map(key => '<option value="' + key + '" title="' + escapeXml(metadataTokens[key].paths.join(' or ')) + '">' + escapeXml(metadataTokens[key].label + ' - ' + metadataTokens[key].paths.join(' or ')) + '</option>').join('');
  }

  function metadataResults(query = '') {
    const matches = matchingMetadata(query);
    if (!matches.length) return '<p class="email-variable-empty" role="status">No matching variables</p>';
    return matches.map(key => {
      const field = metadataTokens[key];
      return '<div class="email-variable-result" role="option" aria-selected="false" id="' + escapeAttribute(options.letterId + '--variable-' + key) + '" data-email-variable-option="' + escapeAttribute(key) + '">'
        + '<span class="email-variable-name">' + escapeText(fieldCaption(key)) + '</span><span aria-hidden="true"> - </span>'
        + '<span class="email-variable-example">Example: ' + escapeText(sampleValue(field.paths) || '(empty)') + '</span><span aria-hidden="true"> - </span>'
        + '<span class="email-variable-path">' + escapeText(fieldPath(field)) + '</span></div>';
    }).join('');
  }

  const valueFunctions = {
    substring:{label:'Part of text',arity:2,more:true,max:3},position:{label:'Current item number',arity:0},last:{label:'Total items in repeat',arity:0},
    'normalize-space':{label:'Trim spaces',arity:1},concat:{label:'Join text',arity:2,more:true},
    'substring-before':{label:'Text before',arity:2},'substring-after':{label:'Text after',arity:2},
    'string-length':{label:'Text length',arity:1},count:{label:'Number of items',arity:1},
    number:{label:'Number value',arity:1},string:{label:'Text value',arity:1}
  };
  const comparisonRules = {equals:'equals',notEquals:'does not equal',contains:'contains',startsWith:'starts with',endsWith:'ends with',greater:'is greater than',less:'is less than',greaterOrEqual:'is at least',lessOrEqual:'is at most',true:'is true / exists',false:'is false / missing'};
  const blankComparison=()=>({comparison:{left:{field:''},operator:'equals',right:{text:''}}});
  function xpathText(value){value=String(value);return value.includes("'")?'concat('+value.split("'").map(part=>"'"+part+"'").join(',"\'",')+')':"'"+value+"'";}
  function splitArguments(text){
    const result=[];let level=0,quote='',start=0;
    for(let index=0;index<text.length;index++){const char=text[index];if(quote){if(char===quote)quote='';continue;}if(char==="'"||char==='"'){quote=char;continue;}if(char==='('||char==='[')level++;else if(char===')'||char===']')level--;else if(char===','&&level===0){result.push(text.slice(start,index).trim());start=index+1;}}
    result.push(text.slice(start).trim());return result;
  }
  function parseBubbleComparison(expression,registerField,resolveBinding=()=>null){
    function operand(text,depth=0){
      if(depth>25)return null;text=text.trim();
      if(/^'[^']*'$|^"[^"]*"$/.test(text))return {text:text.slice(1,-1)};
      if(/^-?\d+(?:\.\d+)?$/.test(text))return {number:text};
      const call=text.match(/^([\w-]+)\(([\s\S]*)\)$/);
      if(call && valueFunctions[call[1]]){const args=(call[2].trim()?splitArguments(call[2]):[]).map(part=>operand(part,depth+1));return args.every(Boolean)?{call:call[1],args}:null;}
      if(/^\$[\w.-]+$/.test(text)){const binding=resolveBinding(text.slice(1));if(binding && /^'[^']*'$|^"[^"]*"$/.test(binding.trim()))return {text:binding.trim().slice(1,-1)};}
      const key=registerField(text);return key?{field:key}:null;
    }
    const text=expression.trim();
    const call=text.match(/^(contains|starts-with|boolean)\(([\s\S]*)\)$/);
    if(call){const args=splitArguments(call[2]).map(value=>operand(value));if(args.every(Boolean) && args.length===(call[1]==='boolean'?1:2))return {comparison:{left:args[0],operator:({contains:'contains','starts-with':'startsWith',boolean:'true'})[call[1]],right:args[1] || {text:''}}};}
    let level=0,quote='';
    for(let index=0;index<text.length;index++){
      const char=text[index];if(quote){if(char===quote)quote='';continue;}if(char==="'"||char==='"'){quote=char;continue;}if(char==='('||char==='[')level++;else if(char===')'||char===']')level--;
      if(level===0 && /[=!<>]/.test(char)){
        const symbol=/^(?:!=|>=|<=|=|>|<)/.exec(text.slice(index))?.[0];if(!symbol)return null;
        const left=operand(text.slice(0,index)),right=operand(text.slice(index+symbol.length));
        return left&&right?{comparison:{left,right,operator:({'=':'equals','!=':'notEquals','>':'greater','<':'less','>=':'greaterOrEqual','<=':'lessOrEqual'})[symbol]}}:null;
      }
    }
    return null;
  }
  function compileBubbleValue(value,depth=0){
    if(!value || depth>25)throw new Error('Choose a value for this bubble.');
    if(Object.hasOwn(value,'field'))return scopedFieldPath(value.field,value.base);
    if(Object.hasOwn(value,'text'))return xpathText(value.text);
    if(Object.hasOwn(value,'number')){if(!String(value.number).trim() || !Number.isFinite(Number(value.number)))throw new Error('Enter a number in this bubble.');return String(Number(value.number));}
    if(value.predicate)return compileConditionTree(value.predicate);
    const fn=valueFunctions[value.call];if(!fn || !Array.isArray(value.args) || value.args.length<fn.arity || (fn.max && value.args.length>fn.max) || (!fn.more && value.args.length!==fn.arity))throw new Error('Complete the value bubbles.');
    return value.call+'('+value.args.map(arg=>compileBubbleValue(arg,depth+1)).join(', ')+')';
  }
  function toolSignature(node){const copy={...node};delete copy.originalTool;return JSON.stringify(copy);}
  function blockDefinitions(nodes=[]){
    const definitions=new Map();for(const fragment of sourceFragments.values())if(fragment.kind==='block-definition')definitions.set(fragment.model.block.name,fragment.model);
    function visit(list){for(const node of list){if(node.block && node.block.name)definitions.set(node.block.name,node);visit(node.children || []);}}visit(nodes);return definitions;
  }
  function validName(name,description){if(!/^[A-Za-z_][\w.-]*$/.test(name || ''))throw new Error('Enter a valid '+description+' name. Start with a letter or underscore.');return name;}
  function scopedFieldPath(key,baseKey){
    if(!metadataTokens[key])throw new Error('Choose a variable for this bubble.');
    const path=fieldPath(metadataTokens[key]);if(!baseKey)return path;
    const base=metadataTokens[baseKey]?.paths[0];
    if(base && path===base)return '.';
    if(!base || !path.startsWith(base+'/'))throw new Error('Choose a field inside the selected current item.');
    return path.slice(base.length+1);
  }
  function itemBaseOptions(){
    const paths=Object.values(metadataTokens).flatMap(field=>field.paths);
    return '<option value="">Whole XML document</option>'+Object.entries(metadataTokens).filter(([,field])=>!field.paths[0].startsWith('$')&&paths.some(path=>path.startsWith(field.paths[0]+'/'))).map(([key,field])=>'<option value="'+escapeAttribute(key)+'">Current '+escapeText(field.label)+' item — '+escapeText(field.paths[0])+'</option>').join('');
  }
  function refreshDefinedHelpers(nodes){
    const previous=JSON.stringify(Object.entries(metadataTokens).filter(([,field])=>field.userHelper));
    for(const [key,field] of Object.entries(metadataTokens))if(field.userHelper){delete metadataTokens[key];delete tokenLabels[key];}
    function visit(list){for(const node of list){
      const helper=node.helper;
      if(node.block)for(const parameter of node.block.parameters || []){
        if(!/^[A-Za-z_][\w.-]*$/.test(parameter.name || ''))continue;
        const key='parameter-'+node.block.name+'-'+parameter.name,path='$'+parameter.name;
        metadataTokens[key]={label:'Parameter: '+parameter.name,paths:[path],userHelper:true};
        const base=metadataTokens[parameter.sampleField]?.paths[0];
        if(base)for(const field of Object.values({...metadataTokens}))if(!field.userHelper && field.paths[0].startsWith(base+'/')){
          const suffix=field.paths[0].slice(base.length+1);metadataTokens[key+':'+suffix]={label:parameter.name+': '+field.label,paths:[path+'/'+suffix],userHelper:true};
        }
      }
      if(helper && /^[A-Za-z_][\w.-]*$/.test(helper.name || '')){
        const key='helper-'+helper.name,path='$'+helper.name;
        metadataTokens[key]={label:'Helper: '+helper.name,paths:[path],userHelper:true};
        if(helper.mode!=='content' && helper.value?.field){
          const base=metadataTokens[helper.value.field]?.paths[0];
          if(base)for(const field of Object.values({...metadataTokens}))if(!field.userHelper && field.paths[0].startsWith(base+'/')){
            const suffix=field.paths[0].slice(base.length+1);metadataTokens[key+':'+suffix]={label:helper.name+': '+field.label,paths:[path+'/'+suffix],userHelper:true};
          }
        }
      }
      visit(node.children || []);
    }}visit(nodes);
    for(const [key,field] of Object.entries(metadataTokens))if(field.userHelper)tokenLabels[key]=field.label;
    return previous!==JSON.stringify(Object.entries(metadataTokens).filter(([,field])=>field.userHelper));
  }
  function parseBubbleTree(expression,registerField,resolveBinding=()=>null,depth=0){
    if(depth>25)return null;let text=expression.trim();
    function split(operator){let level=0,quote='',start=0;const parts=[];for(let index=0;index<text.length;index++){const char=text[index];if(quote){if(char===quote)quote='';continue;}if(char==="'"||char==='"'){quote=char;continue;}if(char==='('||char==='[')level++;else if(char===')'||char===']')level--;if(!level && text.slice(index,index+operator.length)===operator && /\s/.test(text[index-1]||'') && /\s/.test(text[index+operator.length]||'')){parts.push(text.slice(start,index));start=index+operator.length;index=start-1;}}if(!parts.length)return null;parts.push(text.slice(start));return parts;}
    while(text.startsWith('(') && text.endsWith(')')){let level=0,quote='',whole=true;for(let index=0;index<text.length;index++){const char=text[index];if(quote){if(char===quote)quote='';continue;}if(char==="'"||char==='"'){quote=char;continue;}if(char==='(')level++;else if(char===')')level--;if(!level && index<text.length-1){whole=false;break;}}if(!whole)break;text=text.slice(1,-1).trim();}
    const parse=value=>parseBubbleTree(value,registerField,resolveBinding,depth+1);
    for(const join of ['or','and']){const parts=split(join);if(parts){const children=parts.map(parse);return children.every(Boolean)?{join,children}:null;}}
    if(text.startsWith('not(') && text.endsWith(')')){const child=parse(text.slice(4,-1));return child?{not:child}:null;}
    if(/^\$[\w.-]+$/.test(text)){const binding=resolveBinding(text.slice(1));if(binding && !/^\s*['"]/.test(binding) && /\s(?:and|or)\s|^(?:contains|starts-with|not|boolean)\(|[=!<>]/.test(binding))return parse(binding);}
    return parseBubbleComparison(text,registerField,resolveBinding) || parseBubbleComparison('boolean('+text+')',registerField,resolveBinding);
  }
  function compileBubbleComparison(rule){
    if(!comparisonRules[rule.operator])throw new Error('Choose a comparison rule.');
    const left=compileBubbleValue(rule.left);
    if(['true','false'].includes(rule.operator))return (rule.operator==='false'?'not(boolean(':'boolean(')+left+(rule.operator==='false'?'))':')');
    const right=compileBubbleValue(rule.right);
    if(['contains','startsWith'].includes(rule.operator))return (rule.operator==='contains'?'contains':'starts-with')+'('+left+', '+right+')';
    if(rule.operator==='endsWith')return 'substring('+left+', string-length('+left+') - string-length('+right+') + 1) = '+right;
    return left+' '+({equals:'=',notEquals:'!=',greater:'>',less:'<',greaterOrEqual:'>=',lessOrEqual:'<='})[rule.operator]+' '+right;
  }
  function conditionVariableOptions() {
    const frequent = recommendedMetadata().filter(key=>Object.hasOwn(metadataTokens,key));
    const frequentKeys = new Set(frequent);
    const all = Object.keys(metadataTokens).filter(key=>!frequentKeys.has(key)).sort((left,right)=>(metadataTokens[left].label + metadataTokens[left].paths[0]).localeCompare(metadataTokens[right].label + metadataTokens[right].paths[0]));
    const option = key=>'<option value="' + escapeXml(key) + '">' + escapeXml(metadataTokens[key].label + ' - ' + metadataTokens[key].paths.join(' or ')) + '</option>';
    return '<option value="">Variable</option>' + (frequent.length ? '<optgroup label="Frequently Used">' + frequent.map(option).join('') + '</optgroup>' : '')
      + (all.length ? '<optgroup label="All Variables">' + all.map(option).join('') + '</optgroup>' : '');
  }

  const conditionOperators = {notEmpty:'is not empty', empty:'is empty', equals:'equals', notEquals:'does not equal', equalsExactly:'equals exactly', notEqualsExactly:'does not equal exactly', contains:'contains', notContains:'does not contain', startsWith:'starts with', notStartsWith:'does not start with', endsWith:'ends with', notEndsWith:'does not end with', oneOf:'is one of', notOneOf:'is not one of', greater:'is greater than', less:'is less than', greaterOrEqual:'is greater than or equal to', lessOrEqual:'is less than or equal to', numericEquals:'is numerically equal to', numericNotEquals:'is numerically not equal to', exists:'exists', missing:'does not exist', booleanTrue:'evaluates to true', booleanFalse:'evaluates to false'};
  const conditionBubbleRules = {...conditionOperators,notEmpty:'not empty', empty:'empty', equals:'equal to', notEquals:'not equal to', exists:'present', missing:'missing'};
  const unaryConditionRules = ['empty','notEmpty','exists','missing','booleanTrue','booleanFalse'];
  const numericConditionRules = ['greater','less','greaterOrEqual','lessOrEqual','numericEquals','numericNotEquals'];
  function conditionIssue(condition) {
    if (!Object.hasOwn(metadataTokens,condition.field)) return 'Choose a variable for this condition.';
    if (!Object.hasOwn(conditionOperators,condition.operator)) return 'Choose a rule for this condition.';
    if (!unaryConditionRules.includes(condition.operator) && !['equalsExactly','notEqualsExactly'].includes(condition.operator) && !String(condition.value || '').trim()) return 'Enter a comparison value for this condition.';
    if (numericConditionRules.includes(condition.operator) && !Number.isFinite(Number(condition.value))) return 'Enter a number for this condition.';
    if (['oneOf','notOneOf'].includes(condition.operator) && !String(condition.value || '').split('|').some(value=>value.trim())) return 'Enter values separated with |.';
    return '';
  }
  function conditionSource(condition) {
    if (condition && (condition.join || condition.not || condition.comparison || Object.hasOwn(condition,'expression'))) {
      let rule='true()';try {rule=compileConditionTree(condition);}catch(_) { /* Draft conditions remain editable. */ }
      return {kind:'section',sectionTag:'if',label:'Condition: '+(condition.join?'Combined rules':condition.not?'NOT rule':condition.comparison?'Value comparison':'XPath rule'),summary:'Edit this condition and the message below.',rule,markup:'',opening:'<xsl:if test="'+escapeAttribute(rule)+'">',closing:'</xsl:if>'};
    }
    if (!condition || (condition.field !== '' && !Object.hasOwn(metadataTokens,condition.field)) || (condition.operator !== '' && !Object.hasOwn(conditionOperators,condition.operator))) return null;
    if (!condition.field || !condition.operator) return {kind:'section',sectionTag:'if',label:'Condition: Blank condition',summary:'Choose a variable and rule in the bubbles.',rule:'false()',markup:'',opening:'<xsl:if test="false()">',closing:'</xsl:if>'};
    const field = metadataTokens[condition.field];
    const value = String(condition.value || '');
    const literal = value.includes("'") ? 'concat(' + value.split("'").map(part=>"'" + part + "'").join(',"\'",') + ')' : "'" + value + "'";
    const selected = condition.raw ? fieldPath(field) : 'normalize-space(' + fieldPath(field) + ')';
    const exact = fieldPath(field);
    const xpathLiteral = item => item.includes("'") ? 'concat(' + item.split("'").map(part=>"'" + part + "'").join(',"\'",') + ')' : "'" + item + "'";
    const membership = String(condition.value || '').split('|').map(item=>item.trim()).filter(Boolean).map(item=>selected+' = '+xpathLiteral(item)).join(' or ');
    const suffix = 'substring(' + selected + ', string-length(' + selected + ') - string-length(' + literal + ') + 1) = ' + literal;
    const tests = {
      notEmpty:selected + " != ''", empty:selected + " = ''",
      equals:selected + ' = ' + literal, notEquals:selected + ' != ' + literal,
      equalsExactly:exact + ' = ' + literal, notEqualsExactly:exact + ' != ' + literal,
      contains:'contains(' + selected + ', ' + literal + ')',
      notContains:'not(contains(' + selected + ', ' + literal + '))',
      startsWith:'starts-with(' + selected + ', ' + literal + ')', notStartsWith:'not(starts-with(' + selected + ', ' + literal + '))',
      endsWith:suffix, notEndsWith:'not(' + suffix + ')',
      oneOf:'(' + membership + ')', notOneOf:'not(' + membership + ')',
      greater:'number(' + selected + ') > number(' + literal + ')', less:'number(' + selected + ') < number(' + literal + ')',
      greaterOrEqual:'number(' + selected + ') >= number(' + literal + ')', lessOrEqual:'number(' + selected + ') <= number(' + literal + ')',
      numericEquals:'number(' + selected + ') = number(' + literal + ')', numericNotEquals:'number(' + selected + ') != number(' + literal + ')',
      exists:'boolean(' + fieldPath(field) + ')', missing:'not(' + fieldPath(field) + ')',
      booleanTrue:'boolean(' + exact + ')', booleanFalse:'not(boolean(' + exact + '))'
    };
    const rule = tests[condition.operator];
    const description = field.label + ' ' + conditionOperators[condition.operator] + (unaryConditionRules.includes(condition.operator) ? '' : ' “' + value + '”');
    return {kind:'section',sectionTag:'if',label:'Condition: ' + description,summary:'Appears only when ' + description + '.',rule,markup:'',opening:'<xsl:if test="' + escapeAttribute(rule) + '">',closing:'</xsl:if>'};
  }
  function validateXPath(expression, purpose='condition') {
    expression=String(expression).trim();
    if(!expression)throw new Error('Enter an XPath '+purpose+'.');
    if(typeof DOMParser!=='undefined') {
      const syntax=expression.replace(/('[^']*'|"[^"]*")|\$[\w.-]+/g,(match,quoted)=>quoted?match:'_xsl_variable');
      try {new DOMParser().parseFromString('<root/>','application/xml').createExpression(syntax,prefix=>'urn:editor:'+prefix);}
      catch (_) {throw new Error('Enter a valid XPath 1.0 '+purpose+'.');}
    }
    return expression;
  }
  function compileConditionTree(tree,depth=0) {
    if (!tree || depth>30) throw new Error('This condition is too deeply nested.');
    if(tree.comparison)return compileBubbleComparison(tree.comparison);
    if (Object.hasOwn(tree,'expression')) {
      return validateXPath(tree.expression);
    }
    if (tree.not) return 'not(' + compileConditionTree(tree.not,depth+1) + ')';
    if (['and','or'].includes(tree.join) && Array.isArray(tree.children) && tree.children.length) return tree.children.map(child=>'(' + compileConditionTree(child,depth+1) + ')').join(' ' + tree.join + ' ');
    const source=conditionSource(tree); if(!source) throw new Error('Choose an available condition variable and rule.');
    const issue=conditionIssue(tree); if(issue)throw new Error(issue);
    return source.rule;
  }
  function sectionSource(node) {
    if(node.computed || node.dynamicImage || node.blockCall)return {kind:'section',sectionTag:'tool',label:node.computed?'Calculated value':node.dynamicImage?'Image / barcode':'Use reusable block',summary:'Edit the value bubbles below.',markup:'',rule:'',opening:'',closing:''};
    if(node.block)return {kind:'section',sectionTag:'template',label:'Reusable block: '+(node.block.name || 'Name'),summary:'Define reusable content here, then insert it by name. It does not print until called.',markup:'',rule:'',opening:'',closing:''};
    if(node.helper){
      const helper=node.helper,name=helper.name || '';
      let select='';if(helper.mode!=='content'){try{select=compileBubbleValue(helper.value);}catch(_){/* Keep incomplete helper values editable. */}}
      return {kind:'section',sectionTag:'variable',label:'Helper value: '+(name || 'Name'),summary:'Define a reusable value. Conditions and other bubbles can use it below this section.',markup:'',rule:select,
        opening:'<xsl:variable name="'+escapeAttribute(name)+'"'+(helper.mode==='content'?'>':' select="'+escapeAttribute(select)+'">'),closing:'</xsl:variable>'};
    }
    if (node.repeat !== undefined || node.repeatExpression !== undefined) {
      let path=node.repeatExpression !== undefined ? node.repeatExpression : metadataTokens[node.repeat]?.paths[0] || '';
      if(node.repeatBase){try{path=scopedFieldPath(node.repeat,node.repeatBase);}catch(_){path='';}}
      return {kind:'section',sectionTag:'for-each',repeatField:node.repeat,label:'Repeat: '+(metadataTokens[node.repeat]?.label || 'Variable'),summary:'Repeat the content for each selected XML item.',markup:'',rule:path,opening:'<xsl:for-each select="'+escapeAttribute(path)+'">',closing:'</xsl:for-each>'};
    }
    if (['choose','when','otherwise'].includes(node.branch)) {
      const sectionTag=node.branch;
      return {kind:'section',sectionTag,label:sectionTag==='choose'?'Condition: Choose / Otherwise':sectionTag==='when'?'Condition: IF branch':'Condition: Otherwise',summary:sectionTag==='choose'?'Uses the first matching IF; otherwise uses the fallback message.':sectionTag==='when'?'Appears when this rule is the first match.':'Appears when no IF branch matches.',markup:'',rule:sectionTag==='when'?'true()':'',opening:sectionTag==='when'?'<xsl:when test="true()">':'<xsl:'+sectionTag+'>',closing:'</xsl:'+sectionTag+'>'};
    }
    return node.condition ? conditionSource(node.condition) : sourceFragments.get(node.section);
  }
  function conditionTools() {
    if (options.beginnerMode) return '<p>Show a section only when a field meets a rule. You can also write what to show otherwise.</p>'
      + '<button type="button" data-email-add-condition="if">+ Add a condition</button>';
    return '<h3 class="email-tools-heading">Insert condition</h3><p>Insert a blank section, then fill in its bubbles in the document.</p>'
      + '<div class="email-condition-controls"><button type="button" data-email-add-condition="if">Insert IF condition</button><button type="button" data-email-add-condition="choose">Insert Choose / Otherwise</button></div>'
      + '<details class="email-advanced-conditions"><summary>Advanced Conditions</summary><div class="email-condition-controls"><button type="button" data-email-add-condition="visual">Insert complex condition</button><button type="button" data-email-add-condition="helper">Define helper value</button><button type="button" data-email-add-condition="computed">Insert calculated value</button><button type="button" data-email-add-condition="image">Insert dynamic image / barcode</button><button type="button" data-email-add-condition="block">Define reusable block</button><button type="button" data-email-add-condition="call">Insert reusable block</button><button type="button" data-email-add-condition="spacer">Insert blank line</button><button type="button" data-email-add-condition="repeat">Insert Repeat / For Each</button><button type="button" data-email-add-condition="xpath">Insert XPath condition</button></div></details>';
  }

  function metadataTools() {
    const search = options.beginnerMode
      ? '<div class="email-all-metadata"><input type="search" data-email-field-search aria-label="Find a field" placeholder="Search fields, e.g. title">'
      : '<h3 class="email-tools-heading">Insert Variables</h3><div class="email-all-metadata"><label>Search variables<input type="search" data-email-field-search aria-label="Search variables" placeholder="Search name or XML path"></label>';
    return search
      + '<select size="8" hidden tabindex="-1" aria-hidden="true" data-email-metadata-field>' + metadataOptions() + '</select>'
      + '<div class="email-variable-results" data-email-variable-results role="listbox" tabindex="0" aria-label="Matching variables">' + metadataResults() + '</div>'
      + '<button type="button" data-email-insert-selected disabled>Insert selected variable</button>'
      + (options.beginnerMode ? '<label class="delivery-path-toggle"><input type="checkbox"> Show XML paths</label>' : '') + '</div>';
  }

  function templateOmissions(value) {
    const saved=parseBody(value).find(node=>node?.omitTemplateRegions)?.omitTemplateRegions || {};
    return {header:saved.header===true,footer:saved.footer===true};
  }
  function applyTemplateRegions(templateText,state) {
    const omitted=templateOmissions(state.emailBody);
    if(!omitted.header && !omitted.footer)return templateText;
    const xml=new DOMParser().parseFromString(templateText,'application/xml');
    if(xml.querySelector('parsererror'))throw new Error('The letter template could not be updated.');
    for(const call of Array.from(xml.getElementsByTagNameNS(xslNamespace,'call-template'))) {
      const name=(call.getAttribute('name')||'').toLowerCase();
      if((omitted.header && ['head','header','letterheader'].includes(name)) || (omitted.footer && ['lastfooter','footer','letterfooter'].includes(name)))call.remove();
    }
    return new XMLSerializer().serializeToString(xml);
  }

  function getUnchangedTemplate(state) {
    return sourceTemplate && unchangedBodies.get(sourceTemplate)?.has(state.emailBody) ? sourceTemplate : null;
  }

  function applyEmailBodyToTemplate(templateText, state) {
    if (templateText === getUnchangedTemplate(state)) return templateText;
    const xml = new DOMParser().parseFromString(templateText, 'application/xml');
    const body = editableRoot(xml);
    if (xml.querySelector('parsererror') || !body) throw new Error('No editable message area was found in this letter XSL.');
    const content = new DOMParser().parseFromString('<content xmlns:xsl="' + xslNamespace + '">' + renderEmailBody(state.emailBody, state) + '</content>', 'application/xml');
    if (content.querySelector('parsererror')) throw new Error('The edited message could not be compiled.');
    const blockNames=new Set();
    for(const definition of Array.from(content.getElementsByTagNameNS(xslNamespace,'template'))){
      const name=definition.getAttribute('name');validName(name,'block');if(blockNames.has(name))throw new Error('Use a different name for each reusable block.');blockNames.add(name);
      const previous=Array.from(xml.documentElement.children).find(node=>node.namespaceURI===xslNamespace && node.localName==='template' && node.getAttribute('name')===name);
      const replacement=xml.importNode(definition,true);if(previous)previous.replaceWith(replacement);else xml.documentElement.append(replacement);definition.remove();
    }
    if (body.localName === 'template' && !content.getElementsByTagName('html').length) {
      // Clearing a multi-mode letter starts one new message while retaining
      // its shared header/footer and the named templates outside this root.
      const originalHtml=body.querySelector('html'), originalBody=originalHtml?.querySelector('body');
      const html=originalHtml?originalHtml.cloneNode(false):xml.createElement('html');
      const head=originalHtml?.querySelector('head');if(head)html.append(head.cloneNode(true));
      const message=originalBody?originalBody.cloneNode(false):xml.createElement('body');
      const calls=Array.from((originalBody||body).getElementsByTagNameNS(xslNamespace,'call-template'));
      const header=calls.find(node=>/^(head|header|letterHeader)$/.test(node.getAttribute('name')));
      const footer=calls.find(node=>/^(lastFooter|footer|letterFooter)$/.test(node.getAttribute('name')));
      for(const attribute of Array.from(originalBody?.children||[]).filter(node=>node.namespaceURI===xslNamespace && node.localName==='attribute'))message.append(attribute.cloneNode(true));
      if(header)message.append(header.cloneNode(true));
      message.append(...Array.from(content.documentElement.childNodes).map(node=>xml.importNode(node,true)));
      if(footer)message.append(footer.cloneNode(true));html.append(message);body.replaceChildren(html);
    } else if (body.localName === 'body') {
      const regions = Array.from(body.children).filter(node => node.namespaceURI === xslNamespace && node.localName === 'call-template' && /^(head|header|letterHeader|lastFooter|footer|letterFooter)$/.test(node.getAttribute('name')));
      const header = regions.filter(node => /^(head|header|letterHeader)$/.test(node.getAttribute('name')));
      const footer = regions.filter(node => !header.includes(node));
      body.replaceChildren(...header, ...Array.from(content.documentElement.childNodes).map(node => xml.importNode(node, true)), ...footer);
    } else body.replaceChildren(...Array.from(content.documentElement.childNodes).map(node => xml.importNode(node, true)));
    return cleanNamespaces(applyTemplateRegions(new XMLSerializer().serializeToString(xml),state));
  }

  function withLinkText(markup, text) {
    const xml=new DOMParser().parseFromString('<content xmlns:xsl="'+xslNamespace+'">'+markup+'</content>','application/xml');
    const link=xml.querySelector('a');
    if(xml.querySelector('parsererror') || !link) throw new Error('The link display text could not be updated.');
    for(const child of Array.from(link.childNodes)) if(!(child.nodeType===1 && child.namespaceURI===xslNamespace && child.localName==='attribute')) child.remove();
    if (text.trim()) link.append(xml.createTextNode(text));
    else {const label=xml.createElementNS(xslNamespace,'xsl:text');label.textContent=text;link.append(label);}
    return Array.from(xml.documentElement.childNodes).map(node=>new XMLSerializer().serializeToString(node)).join('');
  }

  function safeLink(value) {
    const url = String(value || '').trim();
    return /^(https?:\/\/[^\s<>"']+|mailto:[^\s<>"']+@[^\s<>"']+)$/i.test(url) ? url : '';
  }

  function safeImageUrl(value) {
    const url = safeLink(value);
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function renderCurrentDate(format) {
    const path = 'notification_data/general_data/current_date';
    const value = select => '<xsl:value-of select="' + escapeAttribute(select) + '"/>';
    if (format === 'numerical') return value(path);
    const month = `substring(${path}, 1, 2)`;
    const day = `substring(${path}, 4, 2)`;
    const year = `substring(${path}, 7, 4)`;
    let formatted;
    if (format === 'numerical-europe') formatted = value(`concat(${day}, '/', ${month}, '/', ${year})`);
    else {
      const months = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      const monthName = '<xsl:choose>' + months.map((name,index) => '<xsl:when test="' + escapeAttribute(month + " = '" + String(index + 1).padStart(2,'0') + "'") + '">' + name + '</xsl:when>').join('') + '</xsl:choose>';
      formatted = format === 'readable-europe'
        ? value(`concat(number(${day}), ' ')`) + monthName + value(`concat(' ', ${year})`)
        : monthName + value(`concat(' ', number(${day}), ', ', ${year})`);
    }
    return '<xsl:choose><xsl:when test="' + escapeAttribute(`string-length(${path}) = 10 and substring(${path}, 3, 1) = '/' and substring(${path}, 6, 1) = '/'`) + '">' + formatted + '</xsl:when><xsl:otherwise>' + value(path) + '</xsl:otherwise></xsl:choose>';
  }

  // These are the two address orientations used by the existing slip letters.
  // Keep the address schema choices together so future email letters can use
  // the same inserts without depending on a print letter's template helpers.
  function renderAddressLabel(returnLabel) {
    const value = path => '<xsl:value-of select="' + escapeAttribute(path) + '"/>';
    const present = path => `normalize-space(${path}) != ''`;
    const line = (path, bold = false) => '<xsl:if test="' + escapeAttribute(present(path)) + '"><div>' + (bold ? '<b>' : '') + value(path) + (bold ? '</b>' : '') + '</div></xsl:if>';
    function address(profile) {
      const {name, root, lines, state, country} = profile;
      const city = root + '/city', region = root + '/' + state, postal = root + '/postal_code';
      return line(name, true) + lines.map(field => line(root + '/' + field)).join('')
        + '<xsl:if test="' + escapeAttribute([city, region, postal].map(present).join(' or ')) + '"><div>'
        + value(city) + '<xsl:if test="' + escapeAttribute(present(city) + ' and ' + present(region)) + '">, </xsl:if>'
        + value(region) + '<xsl:if test="' + escapeAttribute('(' + present(city) + ' or ' + present(region) + ') and ' + present(postal)) + '">&#160;</xsl:if>'
        + value(postal) + '</div></xsl:if>' + line(root + '/' + country);
    }
    const flatLines = ['address1','address2','address3','address4','address5'];
    const nestedLines = ['line1','line2','line3','line4','line5'];
    const library = [
      ...['items/physical_item_display_for_printing/owning_library_details','item/owning_library_details','phys_item_display/owning_library_details'].map(path => ({name:'notification_data/' + path + '/name', root:'notification_data/' + path, lines:flatLines, state:'state', country:'country'})),
      ...['library','organization_unit'].map(path => ({name:'notification_data/' + path + '/name', root:'notification_data/' + path + '/address', lines:nestedLines, state:'state_province', country:'country'}))
    ];
    const partner = [
      ...['borrowing_library_address','partner_address'].map(path => ({name:'notification_data/partner_name', root:'notification_data/' + path, lines:nestedLines, state:'state_province', country:'country_display'})),
      {name:'notification_data/partner_name', root:'notification_data/partner_shipping_info_list/partner_shipping_info[1]', lines:flatLines, state:'state', country:'country'}
    ];
    function choose(profiles) {
      return '<xsl:choose>' + profiles.map((profile, index) => {
        const body = address(profile);
        if (index === profiles.length - 1) return '<xsl:otherwise>' + body + '</xsl:otherwise>';
        const test = [...profile.lines.map(field => profile.root + '/' + field), profile.root + '/city', profile.root + '/postal_code'].map(present).join(' or ');
        return '<xsl:when test="' + escapeAttribute(test) + '">' + body + '</xsl:when>';
      }).join('') + '</xsl:choose>';
    }
    const cell = (caption, content, destination) => '<tr><td style="padding:12px;overflow-wrap:anywhere;' + (destination ? 'font-size:18px;text-align:center;' : 'font-size:12px;border-bottom:1px solid #000;') + '"><div style="font-size:11px;font-weight:bold;margin-bottom:6px;">' + caption + '</div>' + content + '</td></tr>';
    return '<table class="shippingLabel" cellspacing="0" cellpadding="0" border="0" style="width:350px;max-width:100%;table-layout:fixed;border-collapse:collapse;border:1px solid #000;">'
      + cell('Return To', choose(returnLabel ? partner : library), false)
      + cell('Ship To', choose(returnLabel ? library : partner), true) + '</table>';
  }

  // The editor stores a small document tree, never arbitrary HTML or XSL.
  function parseBody(value) {
    try {
      const nodes = JSON.parse(value);
      return Array.isArray(nodes) ? nodes : [];
    } catch (_) {
      return [];
    }
  }

  function hasBodyContent(nodes, depth = 0) {
    return depth < 40 && nodes.some(node => node && !node.block && !node.helper && (
      (typeof node.text === 'string' && node.text.trim())
      || node.computed || node.dynamicImage || node.blockCall
      || Object.hasOwn(tokenLabels, node.token)
      || isAlmaLabel(node.label)
      || sourceFragments.has(node.source)
      || (Array.isArray(node.children) && hasBodyContent(node.children, depth + 1))
    ));
  }

  function isSourceVisible(markup, state = {}) {
    return options.isSourceVisible ? options.isSourceVisible(markup, state) : true;
  }

  function setEditorContext(state) {
    editorContext = {...state};
    if (!emailEditor) return;
    for (const chip of emailEditor.querySelectorAll('[data-email-source], [data-email-section]')) {
      const source = sourceFragments.get(chip.dataset.emailSource || chip.dataset.emailSection);
      chip.hidden = source ? source.hidden || !isSourceVisible(source.markup, editorContext) : true;
    }
  }

  // Choose an XML location by its presence in the supplied sample, never by its value.
  // A blank field stays blank; hiding content is the job of explicit conditions.
  function fieldPath(field) {
    if (sampleXml && typeof DOMParser !== 'undefined') {
      if (sampleDocumentText !== sampleXml) {
        sampleDocument = new DOMParser().parseFromString(sampleXml, 'application/xml');
        sampleDocumentText = sampleXml;
      }
      for (const path of field.paths) {
        try { if (sampleDocument.evaluate('boolean(' + path + ')', sampleDocument, null, 3, null).booleanValue) return path; }
        catch (_) { /* Relative fields resolve in the original repeated section. */ }
      }
    }
    return field.paths[0];
  }

  function renderEmailBody(value, state) {
    refreshDefinedHelpers(parseBody(value));
    const attribute = text => escapeAttribute(text).replace(/\{/g, '{{').replace(/\}/g, '}}');
    const text = value => value.trim() ? escapeText(value) : value ? '<xsl:text>' + escapeText(value) + '</xsl:text>' : '';
    function hasHiddenSource(node) {
      const fragment = sourceFragments.get(node.section || node.source);
      return (fragment && !isSourceVisible(fragment.markup, state)) || (node.children || []).some(hasHiddenSource);
    }
    function renderNodes(nodes, depth = 0) {
      const names=new Set();for(const node of nodes){if(node?.helper){if(!/^[A-Za-z_][\w.-]*$/.test(node.helper.name || ''))throw new Error('Enter a helper name using letters, numbers, underscores, or hyphens; start with a letter or underscore.');if(names.has(node.helper.name))throw new Error('Use a different name for each helper value in this section.');names.add(node.helper.name);}}
      return depth >= 40 ? '' : nodes.map(node => renderNode(node, depth)).join('');
    }
    function renderNode(node, depth) {
      if (!node || typeof node !== 'object') return '';
      const originalTool=sourceFragments.get(node.originalTool);
      if(originalTool?.signature===toolSignature(node))return originalTool.markup;
      if(node.computed)return '<xsl:value-of select="'+escapeAttribute(compileBubbleValue(node.computed.value))+'"/>';
      if(node.dynamicImage){const image=node.dynamicImage,allowed=['alt','class','style','width','height'];return '<img'+Object.entries(image.attributes || {}).filter(([name])=>allowed.includes(name)&&!image.attributeValues?.[name]).map(([name,value])=>' '+name+'="'+attribute(String(value))+'"').join('')+'>'+Object.entries({src:image.value,...image.attributeValues}).filter(([name])=>name==='src'||allowed.includes(name)).map(([name,value])=>'<xsl:attribute name="'+name+'"><xsl:value-of select="'+escapeAttribute(compileBubbleValue(value))+'"/></xsl:attribute>').join('')+'</img>';}
      if(node.blockCall){const call=node.blockCall;validName(call.name,'block');const names=new Set();return '<xsl:call-template name="'+escapeAttribute(call.name)+'">'+(call.args || []).map(arg=>{validName(arg.name,'parameter');if(names.has(arg.name))throw new Error('Use a different name for each parameter.');names.add(arg.name);return '<xsl:with-param name="'+escapeAttribute(arg.name)+'" select="'+escapeAttribute(compileBubbleValue(arg.value))+'"/>';}).join('')+'</xsl:call-template>';}
      if(node.block){validName(node.block.name,'block');const names=new Set();return '<xsl:template name="'+escapeAttribute(node.block.name)+'">'+(node.block.parameters || []).map(parameter=>{validName(parameter.name,'parameter');if(names.has(parameter.name))throw new Error('Use a different name for each parameter.');names.add(parameter.name);return '<xsl:param name="'+escapeAttribute(parameter.name)+'"'+(parameter.defaultValue?' select="'+escapeAttribute(compileBubbleValue(parameter.defaultValue))+'"':'')+'/>';}).join('')+renderNodes(node.children || [],depth+1)+'</xsl:template>';}
      if(node.helper && node.helper.mode!=='content')return '<xsl:variable name="'+escapeAttribute(node.helper.name)+'" select="'+escapeAttribute(compileBubbleValue(node.helper.value))+'"/>';
      if (node.condition) compileConditionTree(node.condition);
      if (node.repeatExpression !== undefined) validateXPath(node.repeatExpression,'collection');
      else if (node.repeat !== undefined){if(!Object.hasOwn(metadataTokens,node.repeat))throw new Error('Choose a variable to repeat.');scopedFieldPath(node.repeat,node.repeatBase);}
      const children = Array.isArray(node.children) ? node.children : [];
      const source = sectionSource(node);
      if (source?.kind === 'section') {
        if (!isSourceVisible(source.markup, state)) return '';
        if (source.sectionTag === 'choose') {
          const tags = children.map(child => sectionSource(child)?.sectionTag);
          if (!tags.includes('when') || tags.some(tag => !['when', 'otherwise'].includes(tag)) || tags.filter(tag => tag === 'otherwise').length > 1 || (tags.includes('otherwise') && tags[tags.length - 1] !== 'otherwise')) throw new Error('A choice needs IF branches followed by at most one OTHERWISE branch.');
        }
        let opening = source.opening;
        const rule = node.condition || node.ruleCondition;
        if (rule && ['if', 'when'].includes(source.sectionTag)) opening = opening.replace(/\btest=(['"])[\s\S]*?\1/, 'test="' + escapeAttribute(compileConditionTree(rule)) + '"');
        if (node.repeatField && source.sectionTag === 'for-each') {
          if (!Object.hasOwn(metadataTokens, node.repeatField)) throw new Error('Choose an available field to repeat.');
          opening = opening.replace(/\bselect=(['"])[\s\S]*?\1/, 'select="' + escapeXml(metadataTokens[node.repeatField].paths[0]) + '"');
        }
        return opening + renderNodes(children, depth + 1) + source.closing;
      }
      if (isAlmaLabel(node.label)) return '@@' + node.label + '@@';
      if (sourceFragments.has(node.source)) {
        const original = sourceFragments.get(node.source);
        const markup = original.kind === 'link' && typeof node.linkText === 'string' ? withLinkText(original.markup, node.linkText) : original.markup;
        return isSourceVisible(markup, state) ? markup : '';
      }
      if (typeof node.text === 'string') return text(node.text);
      if (Object.hasOwn(dateTokens,node.token)) return renderCurrentDate(dateTokens[node.token].format);
      if (node.token === 'alma-logo') return '<img src="cid:logo.jpg" alt="logo"/>';
      if (node.token === 'shipping-label' || node.token === 'return-label') return renderAddressLabel(node.token === 'return-label');
      if (node.token === 'hosted-image') {
        const url = safeImageUrl(node.src);
        return url ? '<img src="' + attribute(url) + '" alt="" style="max-width:100%;height:auto;"/>' : '(Add Image URL Here)';
      }
      if (Object.hasOwn(metadataTokens, node.token) || Object.hasOwn(miscTokens, node.token)) {
        const field = metadataTokens[node.token] || miscTokens[node.token];
        return '<xsl:value-of select="' + escapeAttribute(fieldPath(field)) + '"/>';
      }
      if (Object.hasOwn(linkTokens, node.token)) {
        const link = options.renderLinkToken(node.token, state, node.linkText);
        const markup = typeof node.linkText === 'string' && link.markup && !link.handlesLinkText ? withLinkText(link.markup, node.linkText) : link.markup;
        return markup && link.condition && !['true()', 'false()'].includes(link.condition) ? '<xsl:if test="' + escapeAttribute(link.condition) + '">' + markup + '</xsl:if>' : link.condition === 'false()' ? '' : markup;
      }
      if (node.token === 'department-email') {
        const email = String(node.emailAddress ?? state.departmentEmail ?? '').trim();
        return email ? '<a href="mailto:' + attribute(email) + '">' + text(typeof node.emailAddress === 'string' ? email : node.linkText ?? email) + '</a>' : '(Add Email Here)';
      }
      if (node.token === 'custom-link') {
        const url = safeLink(node.href);
        const caption = text(node.linkText || url || '(Add Link Here)');
        return url ? '<a href="' + attribute(url) + '">' + caption + '</a>' : caption;
      }
      if (Object.hasOwn(barcodeTokens, node.token)) {
        const barcode = barcodeTokens[node.token];
        return '<img src="' + barcode.src + '" alt="' + barcode.alt + '" />';
      }
      if (node.tag === 'br') return '<br />';
      if (node.tag === 'p' && !children.length) return '';
      const original = sourceFragments.get(node.originalElement);
      if (original?.kind === 'element' && original.signature === sourceSignature(node) && !hasHiddenSource(node)) return original.markup;
      const content = renderNodes(children, depth + 1);
      if (!allowedTags.has(node.tag)) return content;
      const tag = node.tag === 'p' && children.some(child => ['p', 'div', 'ul', 'ol', 'table'].includes(child?.tag) || ['shipping-label','return-label'].includes(child?.token) || child?.condition || child?.section || child?.branch) ? 'div' : node.tag;
      const style = serializeTextStyle(node.style, tag), styleAttribute = style ? ' style="' + escapeXml(style) + '"' : '';
      if (original?.kind === 'element' && tag !== 'a') {
        let opening = original.opening.replace(/^<[\w:.-]+/, '<' + tag);
        if (style !== serializeTextStyle(original.style, tag)) opening = opening.replace(/\sstyle="[^"]*"/, '').replace(/>$/, styleAttribute + '>');
        return opening + content + '</' + tag + '>';
      }
      if (tag === 'a') {
        const url = safeLink(node.href);
        return url ? '<a href="' + attribute(url) + '"' + styleAttribute + '>' + content + '</a>' : content;
      }
      return '<' + tag + styleAttribute + '>' + content + '</' + tag + '>';
    }
    return renderNodes(parseBody(value));
  }

  function detectTemplateRegions(source) {
    const activeSource = String(source || '').replace(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>/g, '');
    const regions = { header: false, footer: false };
    const calls = activeSource.matchAll(/<[\w.-]+:call-template\b([^>]*?)\/?\s*>/gi);
    for (const call of calls) {
      const name = call[1].match(/\bname\s*=\s*(["'])(.*?)\1/i)?.[2].toLowerCase();
      if (['head', 'header', 'letterheader'].includes(name)) regions.header = true;
      if (['lastfooter', 'footer', 'letterfooter'].includes(name)) regions.footer = true;
    }
    return regions;
  }

  function setupBeginnerTools(group) {
    const tools = group.querySelector('[data-delivery-tools]');
    const sidebar = group.querySelector('.email-editor-inserts');
    if (window.matchMedia('(max-width: 930px)').matches) tools.querySelector('.delivery-info').open = false;
    const place = (target, selector) => tools.querySelector(target).append(...sidebar.querySelectorAll(selector));
    place('[data-fields]', '.email-metadata-tools');
    place('[data-conditions]', '.email-condition-tools');
    place('[data-links]', '.email-link-tools button');
    place('[data-links]', '.email-misc-tools button');
    if (options.downloadHint) {
      const hint = document.createElement('p');
      hint.textContent = options.downloadHint;
      tools.querySelector('[data-links]').before(hint);
    }
    place('[data-barcodes]', '.email-barcode-tools button');
    place('[data-dates]', '.email-date-tools button');
    sidebar.replaceChildren(tools);
    tools.hidden = false;
    group.querySelector('legend + p').textContent = 'Edit the message directly. Use the letter tools to add fields, links and simple conditions.';
    const actions = group.querySelector('.email-message-actions');
    const menu = document.createElement('details');
    menu.className = 'delivery-options';
    menu.innerHTML = '<summary>Letter options</summary>';
    menu.append(actions);
    group.querySelector('.email-editor-toolbar').append(menu);
    if (!options.requireUploadedSources) actions.querySelector('[data-email-alma-default]').textContent = 'Restore Alma default';
    actions.querySelector('[data-email-clear-message]').textContent = 'Clear message';
    actions.addEventListener('click', event => {
      if (event.target.matches('[data-email-alma-default], [data-email-clear-message]')) menu.open = false;
    });
    document.addEventListener('click', event => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') { menu.open = false; menu.querySelector('summary').focus(); }
    });
  }

  function initializeQuestions(mount, helpers = {}) {
    initializeSourceStep(mount);
    const editor = mount.querySelector?.(`[data-letter-question="${options.letterId}"] .email-message-editor`);
    if (!editor) return;
    emailEditor = editor;
    const group = editor.closest('fieldset');
    if (options.beginnerMode) setupBeginnerTools(group);
    function refreshDateExamples() {
      for (const node of group.querySelectorAll('[data-email-insert], .email-date-token')) {
        const token = node.dataset.emailInsert || node.dataset.emailToken;
        if (Object.hasOwn(dateTokens,token)) node.textContent = dateTokenCaption(token);
      }
    }
    refreshDateExamples();
    window.addEventListener('focus', refreshDateExamples);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDateExamples(); });
    const field = group.querySelector('[name="emailBody"]');
    let omittedRegions=templateOmissions(field.value);
    const linkControls = group.querySelector('.email-link-controls');
    const linkInput = group.querySelector('[name="emailEditorLinkUrl"]');
    const linkError = group.querySelector('[id$="email-link-error"]');
    group.addEventListener('click', event => {
      const button = event.target.closest('[data-email-condition-details]');
      if (!button) return;
      event.preventDefault();
      const panel = button.closest('.email-condition-section').querySelector(':scope > [data-email-condition-rule]');
      panel.hidden = !panel.hidden;
      button.setAttribute('aria-expanded', String(!panel.hidden));
    });
    function syncVariableSelection(scroll = false) {
      const select = group.querySelector('[data-email-metadata-field]');
      const list = group.querySelector('[data-email-variable-results]');
      let selected = null;
      for (const row of list.querySelectorAll('[data-email-variable-option]')) {
        const active = row.dataset.emailVariableOption === select.value;
        row.setAttribute('aria-selected', String(active));
        row.classList.toggle('is-selected', active);
        if (active) selected = row;
      }
      if (selected) { list.setAttribute('aria-activedescendant',selected.id); if (scroll) selected.scrollIntoView({block:'nearest'}); }
      else list.removeAttribute('aria-activedescendant');
      group.querySelector('[data-email-insert-selected]').disabled = !select.value;
    }
    function filterVariables(query) {
      const select = group.querySelector('[data-email-metadata-field]');
      const previous = select.value;
      select.innerHTML = metadataOptions(query.trim());
      group.querySelector('[data-email-variable-results]').innerHTML = metadataResults(query.trim());
      if (Array.from(select.options).some(option => option.value === previous)) select.value = previous;
      syncVariableSelection();
      return select;
    }
    group.addEventListener('click', event => {
      const row = event.target.closest('[data-email-variable-option]');
      if (!row || !group.contains(row)) return;
      group.querySelector('[data-email-metadata-field]').value = row.dataset.emailVariableOption;
      syncVariableSelection();
      if (options.beginnerMode) {
        group.querySelector('[data-email-insert-selected]').click();
        return;
      }
      group.querySelector('[data-email-variable-results]').focus();
    });
    group.addEventListener('input', event => {
      if (event.target.matches('[data-email-field-search]')) {
        filterVariables(event.target.value);
        if (options.beginnerMode) group.querySelector('[data-email-variable-results]').scrollTop = 0;
      }
    });
    group.addEventListener('keydown', event => {
      if (event.isComposing) return;
      if (event.target.matches('[data-email-variable-results]') && ['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
        event.preventDefault();event.stopPropagation();
        const select = group.querySelector('[data-email-metadata-field]');
        const keys = Array.from(select.options).map(option => option.value).filter(Boolean);
        let index = keys.indexOf(select.value);
        if (event.key === 'Home') index = 0;
        else if (event.key === 'End') index = keys.length - 1;
        else if (event.key === 'ArrowDown') index = Math.min(keys.length - 1,index + 1);
        else index = index < 0 ? keys.length - 1 : Math.max(0,index - 1);
        select.value = keys[index] || '';syncVariableSelection(true);return;
      }
      if (event.key !== 'Enter') return;
      if (event.target.matches('[data-email-field-search]')) {
        event.preventDefault();
        event.stopPropagation();
        const select = filterVariables(event.target.value);
        if (!select.value && select.options.length > 1) select.selectedIndex = 1;
        syncVariableSelection(true);
        group.querySelector('[data-email-variable-results]').focus();
      } else if (event.target.matches('[data-email-metadata-field], [data-email-variable-results]')) {
        event.preventDefault();
        event.stopPropagation();
        if (group.querySelector('[data-email-metadata-field]').value) group.querySelector('[data-email-insert-selected]').click();
      }
    });
    group.addEventListener('change', event => {
      if (event.target.matches('[data-email-metadata-field]')) syncVariableSelection();
    });
    group.addEventListener('mousedown', event => { if (event.target.closest('[data-email-insert], [data-email-insert-selected], [data-email-variable-option], [data-insert-label]')) event.preventDefault(); });
    let savedRange = null;
    let history = [];
    let historyIndex = -1;
    let activeAssets=null;
    let selectedAtomic=null;
    function captureAssets() {
      return {sourceTemplate,sessionXsl,sessionXml,sampleXml,defaultEmailBody,usingAlmaDefault,fragments:new Map(sourceFragments),metadata:{...metadataTokens},keys:availableMetadataKeys?.slice()};
    }
    function restoreAssets(assets) {
      if(!assets)return;
      ({sourceTemplate,sessionXsl,sessionXml,sampleXml,defaultEmailBody,usingAlmaDefault}=assets);
      sourceFragments.clear();assets.fragments.forEach((value,key)=>sourceFragments.set(key,value));
      Object.keys(metadataTokens).forEach(key=>delete metadataTokens[key]);Object.assign(metadataTokens,assets.metadata);
      availableMetadataKeys=assets.keys?.slice();activeAssets=assets;
      for(const [key,value] of Object.entries(metadataTokens))tokenLabels[key]=value.label;
      group.querySelector('.email-metadata-tools').innerHTML=metadataTools();
      syncSourceControls();
    }
    function syncSourceControls() {
      const question=mount.querySelector(`[data-email-source-question][data-letter-question="${options.letterId}"]`);
      if(!question)return;
      const choice=question.querySelector('[data-email-use-sources]');choice.value=options.requireUploadedSources||sessionXsl||sessionXml?'yes':'no';choice.setAttribute('aria-expanded',String(choice.value==='yes'));
      question.querySelector('[data-email-source-inputs]').hidden=choice.value!=='yes';
      question.querySelector('[data-email-existing-xsl]').value=sessionXsl;question.querySelector('[data-email-existing-xml]').value=sessionXml;
      question.querySelector('[data-email-source-error]').hidden=true;question.querySelector('[data-email-source-status]').hidden=true;
    }

    let openColorPalette = null;
    const selectedColors = { foreColor: '#242424', hiliteColor: '#fff176' };

    function updateColorControl(command, value) {
      const color = normalizeColor(value);
      if (!color) return;
      selectedColors[command] = color;
      const trigger = group.querySelector(`[data-email-color-trigger="${command}"]`);
      trigger.querySelector('.email-color-indicator').style.setProperty('--email-current-color', color);
      const palette = group.querySelector(`[data-email-color-palette="${command}"]`);
      const customInput = palette.querySelector('[data-email-custom-color]');
      if (document.activeElement !== customInput) customInput.value = color;
      const swatches = Array.from(palette.querySelectorAll('[data-email-swatch]'));
      const active = swatches.find(button => button.dataset.emailSwatch === color) || swatches[0];
      for (const button of swatches) {
        const selected = button.dataset.emailSwatch === color;
        button.classList.toggle('is-selected', selected);
        button.setAttribute('aria-checked', String(selected));
        button.tabIndex = button === active ? 0 : -1;
      }
    }

    function closeColorPalettes(returnFocus = false) {
      const trigger = openColorPalette?.trigger;
      group.querySelectorAll('[data-email-color-palette]').forEach(palette => { palette.hidden = true; });
      group.querySelectorAll('[data-email-color-trigger]').forEach(button => button.setAttribute('aria-expanded', 'false'));
      openColorPalette = null;
      if (returnFocus) trigger?.focus();
    }

    function openPalette(command) {
      if (openColorPalette?.command === command) { closeColorPalettes(true); return; }
      rememberSelection();
      closeColorPalettes();
      const trigger = group.querySelector(`[data-email-color-trigger="${command}"]`);
      const palette = group.querySelector(`[data-email-color-palette="${command}"]`);
      openColorPalette = { command, trigger, palette };
      palette.querySelector('.email-color-error').hidden = true;
      updateColorControl(command, selectedColors[command]);
      palette.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      palette.classList.remove('is-above');
      palette.style.setProperty('--email-palette-shift', '0px');
      const rect = palette.getBoundingClientRect();
      const triggerRect = trigger.getBoundingClientRect();
      if (rect.bottom > window.innerHeight - 12 && triggerRect.top > rect.height + 12) palette.classList.add('is-above');
      const viewportWidth = document.documentElement.clientWidth;
      let shift = Math.min(0, viewportWidth - 12 - rect.right);
      if (rect.left + shift < 12) shift += 12 - (rect.left + shift);
      palette.style.setProperty('--email-palette-shift', `${shift}px`);
      palette.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      palette.querySelector('[data-email-swatch][tabindex="0"]').focus({ preventScroll: true });
    }

    function applyPaletteColor(command, value) {
      const color = normalizeColor(value);
      const palette = group.querySelector(`[data-email-color-palette="${command}"]`);
      if (!color) {
        palette.querySelector('.email-color-error').hidden = false;
        palette.querySelector('[data-email-custom-color]').focus();
        return;
      }
      closeColorPalettes();
      runCommand(command, color);
      updateColorControl(command, color);
    }

    function setupColorPalettes() {
      for (const command of Object.keys(selectedColors)) {
        const trigger = group.querySelector(`[data-email-color-trigger="${command}"]`);
        const palette = group.querySelector(`[data-email-color-palette="${command}"]`);
        const swatchGroup = palette.querySelector('.email-color-swatches');
        for (const section of colorPaletteGroups) {
          const heading = document.createElement('div');
          heading.className = 'email-color-section-title';
          heading.setAttribute('role', 'presentation');
          heading.textContent = section.label;
          const grid = document.createElement('div');
          grid.className = 'email-color-swatch-grid';
          grid.setAttribute('role', 'presentation');
          for (const color of section.colors) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'email-color-swatch';
            button.dataset.emailSwatch = color;
            button.style.setProperty('--email-swatch-color', color);
            const channels = [1, 3, 5].map(index => parseInt(color.slice(index, index + 2), 16) / 255)
              .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
            const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
            button.style.setProperty('--email-swatch-ink', luminance > 0.179 ? '#000000' : '#ffffff');
            button.setAttribute('role', 'radio');
            button.setAttribute('aria-label', `${command === 'foreColor' ? 'Text' : 'Highlight'} color ${color}`);
            button.setAttribute('aria-checked', 'false');
            button.title = color.toUpperCase();
            button.tabIndex = -1;
            button.addEventListener('mousedown', event => event.preventDefault());
            button.addEventListener('click', () => applyPaletteColor(command, color));
            grid.append(button);
          }
          swatchGroup.append(heading, grid);
        }
        trigger.addEventListener('click', () => openPalette(command));
        swatchGroup.addEventListener('keydown', event => {
          const buttons = Array.from(swatchGroup.querySelectorAll('[data-email-swatch]'));
          const current = buttons.indexOf(event.target);
          if (current < 0) return;
          const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -8, ArrowDown: 8 };
          let next;
          if (Object.hasOwn(steps, event.key)) next = (current + steps[event.key] + buttons.length) % buttons.length;
          else if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = buttons.length - 1;
          else return;
          event.preventDefault();
          buttons.forEach((button, index) => { button.tabIndex = index === next ? 0 : -1; });
          buttons[next].focus();
        });
        palette.querySelector('[data-email-apply-color]').addEventListener('click', () => {
          applyPaletteColor(command, palette.querySelector('[data-email-custom-color]').value);
        });
        const customInput = palette.querySelector('[data-email-custom-color]');
        customInput.addEventListener('input', () => { palette.querySelector('.email-color-error').hidden = true; });
        customInput.addEventListener('keydown', event => {
          if (event.key === 'Enter') { event.preventDefault(); applyPaletteColor(command, customInput.value); }
        });
        palette.querySelector('[data-email-color-reset]').addEventListener('click', () => {
          closeColorPalettes();
          if (command === 'foreColor') { runCommand('foreColor', '#242424'); updateColorControl(command, '#242424'); }
          else runCommand('removeHighlight');
        });
      }
      document.addEventListener('pointerdown', event => {
        if (openColorPalette && !openColorPalette.trigger.closest('.email-color-picker').contains(event.target)) closeColorPalettes();
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && openColorPalette) {
          event.preventDefault();
          closeColorPalettes(true);
        }
      });
    }

    function captureSelection() {
      const selection = window.getSelection();
      if (!selection.rangeCount || !editor.contains(selection.getRangeAt(0).commonAncestorContainer)) return null;
      const range = selection.getRangeAt(0);
      const path = node => {
        const result = [];
        while (node !== editor) {
          result.unshift(Array.prototype.indexOf.call(node.parentNode.childNodes, node));
          node = node.parentNode;
        }
        return result;
      };
      return { start: path(range.startContainer), startOffset: range.startOffset,
        end: path(range.endContainer), endOffset: range.endOffset };
    }

    function updateHistoryButtons() {
      group.querySelector('[data-email-command="undo"]').disabled = historyIndex <= 0;
      group.querySelector('[data-email-command="redo"]').disabled = historyIndex >= history.length - 1;
    }

    function restoreHistory(delta) {
      const next = historyIndex + delta;
      if (next < 0 || next >= history.length) return;
      historyIndex = next;
      const entry = history[historyIndex];
      clearAtomicSelection();
      restoreAssets(entry.assets);
      field.value = entry.value;
      editor.replaceChildren(makeNodes(parseBody(field.value)));
      omittedRegions=templateOmissions(field.value);showRegions(sourceTemplate);
      savedRange = null;
      if (entry.selection) {
        const locate = path => path.reduce((node, index) => node.childNodes[index] || node, editor);
        const start = locate(entry.selection.start);
        const end = locate(entry.selection.end);
        const limit = node => node.nodeType === 3 ? node.nodeValue.length : node.childNodes.length;
        savedRange = document.createRange();
        savedRange.setStart(start, Math.min(entry.selection.startOffset, limit(start)));
        savedRange.setEnd(end, Math.min(entry.selection.endOffset, limit(end)));
      }
      focusSelection();
      editor.removeAttribute('aria-invalid');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      updateHistoryButtons();
      rememberSelection();
    }

    function makeLabelChip(label) {
      const chip = document.createElement('span');
      chip.className = 'email-label-token';
      chip.dataset.emailLabel = label;
      chip.contentEditable = 'false';
      chip.tabIndex=0;
      chip.textContent = almaLabelCaption(label);
      chip.title = 'Label text is edited in Alma';
      return chip;
    }

    function metadataHint(paths) {
      const value = sampleValue(paths);
      return value ? 'Sample: ' + value : 'No value in this sample. Actual values appear in the preview.';
    }

    function makeValueControls(value,onUpdate,onRebuild,depth=0){
      const wrapper=document.createElement('span');wrapper.className='email-value-bubbles';
      const kind=Object.hasOwn(value,'field')?'field':Object.hasOwn(value,'text')?'text':Object.hasOwn(value,'number')?'number':value.predicate?'predicate':value.call;
      const mode=document.createElement('select');mode.dataset.emailValueKind='';mode.setAttribute('aria-label','Value type');mode.className='email-condition-bubble email-value-kind';
      for(const [key,label] of [['field','Variable'],['text','Text'],['number','Number'],['predicate','True/false rules'],...Object.entries(valueFunctions).filter(([key])=>depth<24 || key===kind).map(([key,fn])=>[key,fn.label])]){const option=document.createElement('option');option.value=key;option.textContent=label;mode.append(option);}mode.value=kind;wrapper.append(mode);
      mode.addEventListener('change',event=>{
        event.stopPropagation();const old=JSON.parse(JSON.stringify(value));Object.keys(value).forEach(key=>delete value[key]);
        Object.assign(value,mode.value==='field'?{field:''}:mode.value==='text'?{text:''}:mode.value==='number'?{number:''}:mode.value==='predicate'?{predicate:{comparison:{left:old,operator:'true',right:{text:''}}}}:{call:mode.value,args:Array.from({length:valueFunctions[mode.value].arity},(_,index)=>index?{text:''}:old)});onRebuild();
      });
      if(kind==='field'){
        const select=document.createElement('select');select.dataset.emailValueField='';select.className='email-condition-bubble email-value-field';select.setAttribute('aria-label','Value variable');select.innerHTML=conditionVariableOptions();select.value=value.field;
        select.addEventListener('change',event=>{event.stopPropagation();value.field=select.value;onUpdate();});wrapper.append(select);
        const base=document.createElement('select');base.dataset.emailValueBase='';base.className='email-condition-bubble';base.setAttribute('aria-label','Field starting point');base.innerHTML=itemBaseOptions();base.value=value.base || '';
        base.addEventListener('change',event=>{event.stopPropagation();if(base.value)value.base=base.value;else delete value.base;onUpdate();});wrapper.append(base);
      }else if(kind==='text' || kind==='number'){
        const input=document.createElement(kind==='text' && String(value.text).length>80?'textarea':'input');if(input.tagName==='INPUT')input.type='text';input.dataset.emailValueLiteral=kind;input.className='email-condition-bubble email-value-literal';input.setAttribute('aria-label',kind==='text'?'Text value':'Number value');input.value=value[kind];input.placeholder=kind==='text'?'Enter text':'Enter number';if(kind==='number')input.inputMode='decimal';
        input.addEventListener('input',event=>{event.stopPropagation();value[kind]=input.value;onUpdate();});wrapper.append(input);
      }else if(kind==='predicate'){
        wrapper.append(makeSection({condition:value.predicate,children:[]},false,next=>{value.predicate=next;onUpdate();}));
      }else{
        value.args.forEach((arg,index)=>{if(index){const separator=document.createElement('span');separator.textContent=kind==='concat'?'+':'using';separator.setAttribute('aria-hidden','true');wrapper.append(separator);}wrapper.append(makeValueControls(arg,onUpdate,onRebuild,depth+1));
          if(valueFunctions[kind].more && value.args.length>valueFunctions[kind].arity && (kind==='concat' || index>=valueFunctions[kind].arity)){const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.title='Remove value part';remove.setAttribute('aria-label','Remove text part');remove.addEventListener('click',()=>{value.args.splice(index,1);onRebuild();});wrapper.append(remove);}
        });
        if(valueFunctions[kind].more && (!valueFunctions[kind].max || value.args.length<valueFunctions[kind].max)){const add=document.createElement('button');add.type='button';add.textContent=kind==='substring'?'+ Length':'+ Text part';add.dataset.emailAddValuePart='';add.addEventListener('click',()=>{value.args.push(kind==='substring'?{number:''}:{text:''});onRebuild();});wrapper.append(add);}
      }
      return wrapper;
    }

    // A single visual rule can represent either IF or one WHEN with OTHERWISE.
    // Keep the imported branch identities until the user changes the rule.
    const simpleRules = {notEmpty:'has a value',empty:'is empty',equals:'equals',notEquals:'does not equal',contains:'contains',notContains:'does not contain'};
    const simpleSections = new WeakMap();
    function simpleRuleFor(node) {
      const source = sectionSource(node);
      const choice = source.sectionTag === 'choose';
      if (choice && (node.children.length < 1 || node.children.length > 2
        || sectionSource(node.children[0])?.sectionTag !== 'when'
        || (node.children.length === 2 && sectionSource(node.children[1])?.sectionTag !== 'otherwise'))) return null;
      if (!choice && source.sectionTag !== 'if') return null;
      const primary = choice ? node.children[0] : node;
      let rule = primary.condition || primary.ruleCondition || sectionSource(primary).editableCondition;
      if (rule?.not?.operator === 'contains') rule = {...rule.not, operator:'notContains'};
      if (!rule || (rule.field !== '' && !metadataTokens[rule.field]) || metadataTokens[rule.field]?.paths[0].startsWith('$')) return null;
      if (['equalsExactly','notEqualsExactly'].includes(rule.operator)) {
        const equal = rule.operator === 'equalsExactly';
        rule = {...rule, raw:true, operator:rule.value === '' ? (equal ? 'empty' : 'notEmpty') : (equal ? 'equals' : 'notEquals')};
      }
      if (!Object.hasOwn(simpleRules, rule.operator)) return null;
      return {rule, primary, alternative:choice ? node.children[1] : null};
    }

    function deliveryRemoveButton(section, label) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'delivery-section-remove';
      button.dataset.emailRemoveCondition = '';
      button.setAttribute('aria-label', label);
      button.title = label + ' and its contents. Undo restores it.';
      button.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M4 4l8 8M4 12l8-8"/></svg>';
      button.addEventListener('click', () => {
        clearAtomicSelection();
        const caret = document.createRange();
        const host = section.parentElement;
        caret.setStartBefore(section);
        section.remove();
        if (!host.childNodes.length) {
          const paragraph = document.createElement('p');
          paragraph.append(document.createElement('br'));
          host.append(paragraph);
          caret.selectNodeContents(paragraph);
        }
        caret.collapse(true);
        placeCaret(caret);
        sync();
      });
      return button;
    }

    function protectedBlock(node, source) {
      const block = document.createElement('section');
      block.className = 'email-condition-section delivery-protected-block';
      block.contentEditable = 'false';
      block.tabIndex = 0;
      block.hidden = source.hidden || !isSourceVisible(source.markup, editorContext);
      // Export the entire original fragment, including nested rules and loops.
      block.dataset.emailTool = JSON.stringify(node.section ? {source:node.section} : node);
      const heading = document.createElement('div');
      heading.className = 'email-condition-heading';
      heading.dataset.emailConditionChrome = '';
      heading.innerHTML = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4"><rect x="3" y="7" width="10" height="8" rx="2"/><path d="M5 7V5a3 3 0 0 1 6 0v2M8 10v2"/></svg>';
      const label = document.createElement('strong');
      const name = node.blockCall?.name || node.helper?.name;
      label.textContent = name ? readable(name.replace(/([a-z])([A-Z])/g,'$1 $2')) : source.label.replace(/^(Condition|Template): /,'');
      const note = document.createElement('span');
      note.textContent = 'Managed by the original letter template';
      heading.append(label, note, deliveryRemoveButton(block, 'Remove protected section'));
      block.setAttribute('role','group');
      block.setAttribute('aria-label',label.textContent);
      block.append(heading);
      return block;
    }

    function makeSimpleSection(node, layoutMode) {
      const model = simpleRuleFor(node);
      if (!model) return protectedBlock(node, sectionSource(node));
      const {rule,primary,alternative} = model;
      const section = document.createElement('section');
      section.className = 'email-condition-section delivery-condition';
      section.contentEditable = 'false';
      section.tabIndex = 0;
      section.setAttribute('role','group');
      if (node.section) {
        section.dataset.emailSection = node.section;
        section.hidden = !isSourceVisible(sectionSource(node).markup, editorContext);
      }
      const heading = document.createElement('div');
      heading.className = 'email-condition-heading';
      heading.dataset.emailConditionChrome = '';
      heading.innerHTML = '<div class="delivery-rule"><strong>Show this section when</strong>'
        + '<select aria-label="Condition variable" data-email-edit-condition-field></select>'
        + '<select aria-label="Condition rule" data-email-edit-condition-operator></select>'
        + '<input type="text" aria-label="Condition comparison value" data-email-edit-condition-value placeholder="Value" hidden></div>'
        + '<button type="button" data-email-add-alternative>+ Add alternative text</button>'
        + '<span class="email-condition-edit-error" role="alert" hidden></span>';
      heading.append(deliveryRemoveButton(section, 'Remove condition'));
      const variable = heading.querySelector('[data-email-edit-condition-field]');
      const operator = heading.querySelector('[data-email-edit-condition-operator]');
      const value = heading.querySelector('[data-email-edit-condition-value]');
      const add = heading.querySelector('[data-email-add-alternative]');
      const error = heading.querySelector('[role="alert"]');
      variable.innerHTML = beginnerFieldOptions();
      variable.value = rule.field;
      if (rule.field && !variable.value) variable.add(new Option(metadataTokens[rule.field].label,rule.field,false,true));
      for (const [key,label] of Object.entries(simpleRules)) operator.add(new Option(label,key));
      operator.value = rule.operator;
      value.value = rule.value || '';
      function content(children, label) {
        const area = document.createElement('div');
        area.className = 'email-condition-body';
        area.contentEditable = 'true';
        area.setAttribute('role','textbox');
        area.setAttribute('aria-label',label);
        area.setAttribute('aria-multiline','true');
        area.append(makeNodes(children,layoutMode));
        return area;
      }
      const body = content(primary.children, 'Text to show when the rule matches');
      body.dataset.emailSectionBody = '';
      section.append(heading,body);
      let other = null;
      let current = rule;
      let changed = false;
      function refresh(event) {
        if (event) {
          event.stopPropagation();
          changed = true;
          delete section.dataset.emailSection;
          current = {field:variable.value,operator:operator.value,value:value.value};
        }
        if (!section.dataset.emailSection) section.dataset.emailCondition = JSON.stringify(current);
        value.hidden = unaryConditionRules.includes(current.operator);
        section.setAttribute('aria-label','Show this section when ' + variable.selectedOptions[0].textContent + ' ' + simpleRules[current.operator]);
        const issue = conditionIssue(current);
        error.textContent = issue;
        error.hidden = !event || !issue;
        if (event) sync();
      }
      heading.addEventListener('input',refresh);
      heading.addEventListener('change',refresh);
      heading.addEventListener('keydown',event => {
        if (event.key === 'Enter' && event.target === value) {event.preventDefault(); body.focus();}
      });
      refresh();
      function addAlternative(children) {
        add.hidden = true;
        const bar = document.createElement('div');
        bar.className = 'delivery-alternative';
        bar.dataset.emailConditionChrome = '';
        bar.innerHTML = '<strong>Otherwise, show</strong><button type="button" data-email-remove-alternative>Remove alternative</button>';
        other = content(children, 'Alternative text');
        other.dataset.emailAlternativeBody = '';
        section.append(bar,other);
        bar.querySelector('button').addEventListener('click',() => {
          bar.remove();
          other.remove();
          other = null;
          add.hidden = false;
          body.focus();
          sync();
        });
      }
      if (alternative) addAlternative(alternative.children);
      add.addEventListener('click',() => {
        addAlternative([{tag:'p',children:[{tag:'br'}]}]);
        const caret = document.createRange();
        caret.selectNodeContents(other.firstChild);
        caret.collapse(true);
        placeCaret(caret);
        sync();
      });
      // Reuse the editor's normal IF and CHOOSE models for preview, export and undo.
      simpleSections.set(section, () => {
        const children = readNodes(body);
        if (!changed && node.section && Boolean(other) === Boolean(alternative)) {
          if (primary === node) return {...node,children};
          const branches = [{...primary,children}];
          if (alternative) branches.push({...alternative,children:readNodes(other)});
          return {...node,children:branches};
        }
        if (!other) return {condition:current,children};
        return {branch:'choose', children:[
          {branch:'when',ruleCondition:current,children},
          {branch:'otherwise',children:readNodes(other)}
        ]};
      });
      return section;
    }

    function makeSection(node, layoutMode, onEdit = null) {
      if (options.beginnerMode) return makeSimpleSection(node,layoutMode);
      const source = sectionSource(node);
      const section = document.createElement('section');
      section.className = 'email-condition-section';
      if (node.branch) section.dataset.emailBranch=node.branch;
      if (node.ruleCondition) section.dataset.emailRuleCondition = JSON.stringify(node.ruleCondition);
      if (node.repeatField) section.dataset.emailRepeatField = node.repeatField;
      if (node.repeat !== undefined) section.dataset.emailRepeat = node.repeat;
      if (node.repeatExpression !== undefined) section.dataset.emailRepeatExpression = node.repeatExpression;
      if (node.repeatBase) section.dataset.emailRepeatBase=node.repeatBase;
      if (node.helper) section.dataset.emailHelper=JSON.stringify(node.helper);
      if(node.originalTool)section.dataset.emailOriginalTool=node.originalTool;
      if(node.block)section.dataset.emailBlock=JSON.stringify(node.block);
      if(node.computed || node.dynamicImage || node.blockCall){const tool={...node};delete tool.children;section.dataset.emailTool=JSON.stringify(tool);}
      if (node.condition) section.dataset.emailCondition = JSON.stringify(node.condition);
      else if (node.section) section.dataset.emailSection = node.section;
      section.contentEditable = 'false';
      section.tabIndex=0;
      section.hidden = !isSourceVisible(source.markup, editorContext);
      section.setAttribute('role', 'group');
      section.setAttribute('aria-label', source.label);
      const heading = document.createElement('div');
      heading.className = 'email-condition-heading';
      heading.dataset.emailConditionChrome = '';
      const title = document.createElement('strong'); title.textContent = source.label;
      const summary = document.createElement('span'); summary.textContent = source.summary;
      const details = document.createElement('button');
      details.type = 'button'; details.textContent = 'Condition details'; details.dataset.emailConditionDetails = '';
      details.setAttribute('aria-expanded','false'); details.setAttribute('aria-label','Condition details: ' + source.label.replace(/^Condition: /,''));
      heading.append(title,summary,details);
      const rule = document.createElement('div');
      rule.className = 'email-condition-rule'; rule.dataset.emailConditionRule = ''; rule.dataset.emailConditionChrome = ''; rule.hidden = true;
      const explanation = document.createElement('p'); explanation.textContent = source.summary + ' The rule is protected while you edit the message below.';
      rule.append(explanation);
      if (source.rule) { const code = document.createElement('code'); code.textContent = source.rule; rule.append(code); }
      const body = document.createElement('div');
      body.className = 'email-condition-body'; body.dataset.emailSectionBody = '';
      body.contentEditable = source.sectionTag === 'choose' ? 'false' : 'true';
      if (source.sectionTag !== 'choose') {
        body.setAttribute('role','textbox'); body.setAttribute('aria-multiline','true');
        body.setAttribute('aria-label','Message content: ' + source.label.replace(/^Condition: /,''));
      }
      body.append(makeNodes(node.children || [], layoutMode));
      if(onEdit){section.classList.add('email-value-predicate');body.hidden=true;}
      if(node.helper){
        const helper=JSON.parse(JSON.stringify(node.helper));
        heading.classList.add('email-condition-heading-editable');
        const controls=document.createElement('div');controls.className='email-helper-controls';
        const nameLabel=document.createElement('label');nameLabel.textContent='Helper name';const name=document.createElement('input');name.type='text';name.dataset.emailHelperName='';name.value=helper.name;name.placeholder='Example: headerImage';nameLabel.append(name);
        const mode=document.createElement('select');mode.dataset.emailHelperMode='';mode.setAttribute('aria-label','Helper value type');mode.innerHTML='<option value="value">Value bubbles / XML items</option><option value="content">Conditional content below</option>';mode.value=helper.mode || 'value';
        const values=document.createElement('div');const error=document.createElement('span');error.className='email-condition-edit-error';error.setAttribute('role','alert');
        function update(){
          helper.name=name.value;helper.mode=mode.value;section.dataset.emailHelper=JSON.stringify(helper);
          values.hidden=helper.mode==='content';body.hidden=helper.mode!=='content';
          error.textContent=helper.name && !/^[A-Za-z_][\w.-]*$/.test(helper.name)?'Start with a letter or underscore; use letters, numbers, underscores, or hyphens.':'';
          sync();
        }
        function rebuild(){values.replaceChildren(makeValueControls(helper.value,update,rebuild));update();}
        name.addEventListener('input',event=>{event.stopPropagation();update();});mode.addEventListener('change',event=>{event.stopPropagation();update();});
        values.append(makeValueControls(helper.value,update,rebuild));values.hidden=helper.mode==='content';body.hidden=helper.mode!=='content';
        controls.append(nameLabel,mode,values,error);heading.append(controls);
        summary.textContent='Define this before the rules that use it. For conditional content, insert IF or Choose sections in its message area.';
      }
      if(node.computed || node.dynamicImage || node.blockCall || node.block){
        heading.classList.add('email-condition-heading-editable');
        const model=JSON.parse(JSON.stringify(node));const controls=document.createElement('div');controls.className='email-helper-controls';
        const error=document.createElement('span');error.className='email-condition-edit-error';error.setAttribute('role','alert');
        function commit(){
          if(model.block)section.dataset.emailBlock=JSON.stringify(model.block);else{const tool={...model};delete tool.children;section.dataset.emailTool=JSON.stringify(tool);}
          error.textContent='';sync();
        }
        function textControl(label,value,change,attribute){
          const wrapper=document.createElement('label');wrapper.textContent=label;const input=document.createElement('input');input.type='text';input.value=value || '';if(attribute)input.setAttribute(attribute,'');input.addEventListener('input',event=>{event.stopPropagation();change(input.value);commit();});wrapper.append(input);return wrapper;
        }
        function rebuild(){draw();commit();}
        function valueControl(value){return makeValueControls(value,commit,rebuild);}
        function draw(){
          controls.replaceChildren();
          if(model.computed)controls.append(valueControl(model.computed.value));
          if(model.dynamicImage){
            model.dynamicImage.attributes ||= {};
            controls.append(valueControl(model.dynamicImage.value));
            const label=document.createElement('label'),compute=document.createElement('input');compute.type='checkbox';compute.dataset.emailComputeAlt='';compute.checked=Boolean(model.dynamicImage.attributeValues?.alt);label.append(compute,document.createTextNode('Build alternative text with value bubbles'));compute.addEventListener('change',()=>{model.dynamicImage.attributeValues ||= {};if(compute.checked)model.dynamicImage.attributeValues.alt={text:model.dynamicImage.attributes.alt || ''};else{delete model.dynamicImage.attributeValues.alt;model.dynamicImage.attributes.alt='';}rebuild();});controls.append(label);
            if(model.dynamicImage.attributeValues?.alt)controls.append(valueControl(model.dynamicImage.attributeValues.alt));else controls.append(textControl('Alternative text',model.dynamicImage.attributes.alt,value=>model.dynamicImage.attributes.alt=value,'data-email-image-alt'));
            for(const name of ['width','height'])controls.append(textControl(name==='width'?'Width (optional)':'Height (optional)',model.dynamicImage.attributes[name],value=>{if(value)model.dynamicImage.attributes[name]=value;else delete model.dynamicImage.attributes[name];},'data-email-image-'+name));
          }
          if(model.block){
            controls.append(textControl('Block name',model.block.name,value=>model.block.name=value,'data-email-block-name'));
            for(const [index,parameter] of (model.block.parameters || []).entries()){
              const row=document.createElement('div');row.className='email-block-parameter';row.dataset.emailBlockParameter='';
              row.append(textControl('Parameter name',parameter.name,value=>parameter.name=value,'data-email-parameter-name'));
              const sample=document.createElement('select');sample.setAttribute('aria-label','Parameter sample XML field');sample.dataset.emailParameterSample='';sample.innerHTML='<option value="">No XML collection sample</option>'+Object.entries(metadataTokens).filter(([,field])=>!field.paths[0].startsWith('$')).map(([key,field])=>'<option value="'+escapeAttribute(key)+'">'+escapeText(field.label+' — '+field.paths[0])+'</option>').join('');sample.value=parameter.sampleField || '';sample.addEventListener('change',()=>{parameter.sampleField=sample.value;commit();});row.append(sample);
              const useDefault=document.createElement('label');const checkbox=document.createElement('input');checkbox.type='checkbox';checkbox.checked=Boolean(parameter.defaultValue);checkbox.dataset.emailParameterDefault='';checkbox.addEventListener('change',()=>{if(checkbox.checked)parameter.defaultValue={text:''};else delete parameter.defaultValue;rebuild();});useDefault.append(checkbox,document.createTextNode('Default value'));row.append(useDefault);
              if(parameter.defaultValue)row.append(valueControl(parameter.defaultValue));
              const removeParameter=document.createElement('button');removeParameter.type='button';removeParameter.textContent='Remove parameter';removeParameter.addEventListener('click',()=>{model.block.parameters.splice(index,1);rebuild();});row.append(removeParameter);controls.append(row);
            }
            const add=document.createElement('button');add.type='button';add.textContent='Add parameter';add.dataset.emailAddParameter='';add.addEventListener('click',()=>{model.block.parameters ||= [];model.block.parameters.push({name:''});rebuild();});controls.append(add);
          }
          if(model.blockCall){
            const definitions=blockDefinitions(readNodes(editor)),select=document.createElement('select');select.dataset.emailBlockSelect='';select.setAttribute('aria-label','Reusable block');select.innerHTML='<option value="">Choose reusable block</option>'+Array.from(definitions.keys()).map(name=>'<option value="'+escapeAttribute(name)+'">'+escapeText(name)+'</option>').join('');select.value=model.blockCall.name;
            select.addEventListener('change',()=>{model.blockCall.name=select.value;model.blockCall.args=(blockDefinitions(readNodes(editor)).get(select.value)?.block.parameters || []).map(parameter=>({name:parameter.name,value:JSON.parse(JSON.stringify(parameter.defaultValue || {text:''}))}));rebuild();});controls.append(select);
            for(const [index,arg] of (model.blockCall.args || []).entries()){
              const row=document.createElement('div');row.className='email-block-parameter';row.dataset.emailBlockArgument='';row.append(textControl('Parameter',arg.name,value=>arg.name=value,'data-email-argument-name'),valueControl(arg.value));
              const removeArgument=document.createElement('button');removeArgument.type='button';removeArgument.textContent='Use default / omit parameter';removeArgument.addEventListener('click',()=>{model.blockCall.args.splice(index,1);rebuild();});row.append(removeArgument);controls.append(row);
            }
            const addArgument=document.createElement('button');addArgument.type='button';addArgument.textContent='Add parameter value';addArgument.dataset.emailAddArgument='';addArgument.addEventListener('click',()=>{model.blockCall.args ||= [];model.blockCall.args.push({name:'',value:{text:''}});rebuild();});controls.append(addArgument);
            const edit=document.createElement('button');edit.type='button';edit.textContent='Edit block definition';edit.dataset.emailEditBlock='';edit.addEventListener('click',()=>{
              const definition=blockDefinitions(readNodes(editor)).get(model.blockCall.name);if(!definition){error.textContent='Define this reusable block first.';return;}
              const existing=Array.from(editor.querySelectorAll('[data-email-block]')).find(item=>JSON.parse(item.dataset.emailBlock).name===model.blockCall.name);
              const target=existing || makeSection(JSON.parse(JSON.stringify(definition)),false);if(!existing)editor.prepend(target);sync();target.scrollIntoView({block:'center'});target.querySelector('[data-email-block-name]').focus();
            });controls.append(edit);
          }
          controls.append(error);
        }
        draw();heading.append(controls);if(!node.block)body.hidden=true;
      }
      const editableTree = node.condition || node.ruleCondition || source.editableCondition;
      const candidate = node.condition || (source.sectionTag === 'if' && !node.ruleCondition ? editableTree : null);
      const initialCondition = candidate && !candidate.join && !candidate.not && !candidate.comparison && !Object.hasOwn(candidate,'expression') ? candidate : null;
      if (initialCondition) {
        heading.classList.add('email-condition-heading-editable');
        const sentence = document.createElement('div'); sentence.className = 'email-condition-sentence';
        const variable = document.createElement('select');
        variable.className = 'email-condition-bubble email-condition-variable'; variable.dataset.emailEditConditionField = '';
        variable.setAttribute('aria-label','Condition variable');
        variable.innerHTML = conditionVariableOptions();
        variable.value = initialCondition.field;
        variable.title = metadataTokens[initialCondition.field]?.paths.join(' or ') || 'Choose a variable';
        const variableBubble = document.createElement('span'); variableBubble.className = 'email-condition-variable-bubble';
        const variableCaption = document.createElement('span'); variableCaption.setAttribute('aria-hidden','true');
        variableBubble.append(variableCaption,variable);
        const operator = document.createElement('select');
        operator.className = 'email-condition-bubble email-condition-rule-select'; operator.dataset.emailEditConditionOperator = '';
        operator.setAttribute('aria-label','Condition rule');
        const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Rule';operator.append(placeholder);
        for (const [key,label] of Object.entries(conditionBubbleRules)) { const option = document.createElement('option'); option.value=key; option.textContent=label; operator.append(option); }
        operator.value = initialCondition.operator;
        const comparison = document.createElement('input'); comparison.type = 'text';
        comparison.className = 'email-condition-bubble email-condition-comparison'; comparison.dataset.emailEditConditionValue = '';
        comparison.setAttribute('aria-label','Condition comparison value'); comparison.placeholder = 'Value'; comparison.value = initialCondition.value || '';
        const lead = document.createElement('strong'); lead.textContent = 'IF';
        sentence.append(lead,variableBubble,document.createTextNode('is'),operator,comparison,document.createTextNode('.'));
        title.replaceWith(sentence);
        const error = document.createElement('span'); error.className = 'email-condition-edit-error'; error.setAttribute('role','alert');
        heading.append(error);
        function refreshCondition(save) {
          const condition = {...initialCondition,field:variable.value,operator:operator.value,value:comparison.value};
          if (condition.operator !== initialCondition.operator) delete condition.raw;
          const current = conditionSource(condition);
          comparison.hidden = !condition.operator || unaryConditionRules.includes(condition.operator);
          comparison.inputMode = numericConditionRules.includes(condition.operator) ? 'decimal' : 'text';
          comparison.placeholder = ['oneOf','notOneOf'].includes(condition.operator) ? 'Value 1 | Value 2' : 'Value';
          comparison.title = ['oneOf','notOneOf'].includes(condition.operator) ? 'Separate list values with |' : 'Comparison value';
          const issue = conditionIssue(condition);
          error.textContent = issue; error.hidden = !issue || !save;
          comparison.setAttribute('aria-invalid',String(Boolean(issue)));
          variableCaption.textContent = (metadataTokens[condition.field]?.label || 'Variable') + ' ▾';
          variable.title = metadataTokens[condition.field]?.paths.join(' or ') || 'Choose a variable';
          operator.style.width = Math.max(13,(conditionBubbleRules[condition.operator] || 'Rule').length + 8) + 'ch';
          comparison.style.width = Math.min(27,Math.max(10,comparison.value.length + 3)) + 'ch';
          if (save || node.condition) {
            section.dataset.emailCondition = JSON.stringify(condition);
            delete section.dataset.emailSection;
          }
          section.setAttribute('aria-label',save || node.condition ? current.label : source.label);
          body.setAttribute('aria-label','Message content: ' + (save || node.condition ? current.label : source.label).replace(/^Condition: /,''));
          details.setAttribute('aria-label','Condition details: ' + (save || node.condition ? current.label : source.label).replace(/^Condition: /,''));
          summary.textContent = 'Edit the bubbles to change when the message below appears.';
          explanation.textContent = save || node.condition ? current.summary : source.summary;
          let code = rule.querySelector('code'); if (!code) { code=document.createElement('code'); rule.append(code); } code.textContent = save || node.condition ? current.rule : source.rule;
          if (save) { if(onEdit)onEdit(condition); else sync(); }
        }
        sentence.addEventListener('input', event=>{event.stopPropagation(); refreshCondition(true);});
        sentence.addEventListener('change', event=>{event.stopPropagation(); refreshCondition(true);});
        sentence.addEventListener('keydown', event=>{ if (event.key === 'Enter') { event.preventDefault(); body.focus(); } });
        refreshCondition(false);
      }
      if (!initialCondition && editableTree) {
        const tree=JSON.parse(JSON.stringify(editableTree));
        heading.classList.add('email-condition-heading-editable');
        const expression=document.createElement('div'); expression.className='email-condition-expression';
        const lead=document.createElement('strong');lead.textContent='IF';expression.append(lead);
        const error=document.createElement('span');error.className='email-condition-edit-error';error.setAttribute('role','alert');error.hidden=true;heading.append(error);
        function updateTree() {
          section.dataset[node.condition?'emailCondition':'emailRuleCondition']=JSON.stringify(tree);
          try {const test=compileConditionTree(tree);rule.querySelector('code').textContent=test;error.hidden=true;} catch(issue){error.textContent=issue.message;error.hidden=false;}
          if(onEdit)onEdit(tree);else sync();
        }
        function rebuildTree() {
          section.dataset[node.condition?'emailCondition':'emailRuleCondition']=JSON.stringify(tree);
          const saved=readNodes({childNodes:[section]})[0];
          const replacement=makeSection(saved,layoutMode,onEdit);section.replaceWith(replacement);if(onEdit)onEdit(tree);else sync();
        }
        function replaceRule(item,next) {
          const copy=JSON.parse(JSON.stringify(next));
          Object.keys(item).forEach(key=>delete item[key]);Object.assign(item,copy);rebuildTree();
        }
        function ruleActions(item,remove) {
          const controls=document.createElement('span');controls.className='email-condition-inline-actions';
          if(item.field!==undefined){
            const values=document.createElement('button');values.type='button';values.textContent='Value bubbles';values.dataset.emailRuleBubbles='';
            values.addEventListener('click',()=>{let next=blankComparison();try{next=parseBubbleTree(compileConditionTree(item),path=>Object.keys(metadataTokens).find(key=>metadataTokens[key].paths.includes(path))) || next;}catch(_){}replaceRule(item,next);});controls.append(values);
          }
          for (const operation of ['and','or','not']) {
            const button=document.createElement('button');button.type='button';button.textContent=operation.toUpperCase();button.dataset.emailRuleOp=operation;button.title='Group this rule with '+operation.toUpperCase();
            button.addEventListener('click',()=>{const previous=JSON.parse(JSON.stringify(item));replaceRule(item,operation==='not'?{not:previous}:{join:operation,children:[previous,{field:'',operator:'',value:''}]});});controls.append(button);
          }
          if(remove){const button=document.createElement('button');button.type='button';button.textContent='Remove rule';button.dataset.emailRemoveRule='';button.addEventListener('click',remove);controls.append(button);}
          return controls;
        }
        function valueControls(value,depth=0){return makeValueControls(value,updateTree,rebuildTree,depth);}
        function treeControls(item,depth=0,remove=null) {
          if (item.not) {
            const wrapper=document.createElement('div');wrapper.className='email-condition-logic-group';
            const label=document.createElement('strong');label.textContent='NOT';
            const unwrap=document.createElement('button');unwrap.type='button';unwrap.textContent='Remove NOT';unwrap.addEventListener('click',()=>replaceRule(item,item.not));
            wrapper.append(label,unwrap,treeControls(item.not,depth+1));return wrapper;
          }
          if(item.comparison){
            const wrapper=document.createElement('div');wrapper.className='email-comparison-bubbles';wrapper.dataset.emailComparison='';
            wrapper.append(valueControls(item.comparison.left));
            const operator=document.createElement('select');operator.className='email-condition-bubble email-condition-rule-select';operator.dataset.emailComparisonOperator='';operator.setAttribute('aria-label','Comparison rule');
            for(const [key,label] of Object.entries(comparisonRules)){const option=document.createElement('option');option.value=key;option.textContent=label;operator.append(option);}operator.value=item.comparison.operator;
            operator.addEventListener('change',event=>{event.stopPropagation();item.comparison.operator=operator.value;rebuildTree();});wrapper.append(operator);
            if(!['true','false'].includes(item.comparison.operator))wrapper.append(valueControls(item.comparison.right));
            wrapper.append(ruleActions(item,remove));return wrapper;
          }
          if (Object.hasOwn(item,'expression')) {
            const wrapper=document.createElement('label');wrapper.className='email-xpath-condition';wrapper.textContent='XPath condition';
            const input=document.createElement('textarea');input.dataset.emailEditXpath='';input.setAttribute('aria-label','XPath condition');input.rows=3;input.value=item.expression;input.placeholder="contains(notification_data/partner_name, 'Library')";
            const help=document.createElement('small');help.textContent='XPath 1.0. XSL variables must be defined in the surrounding template.';
            input.addEventListener('input',event=>{event.stopPropagation();item.expression=input.value;updateTree();});wrapper.append(input,help,ruleActions(item,remove));return wrapper;
          }
          if (item.join) {
            const group=document.createElement('div');group.className='email-condition-logic-group';
            const connectors=[];
            item.children.forEach((child,index)=>{
              if(index) {const join=document.createElement('select');join.className='email-condition-bubble email-condition-join';join.setAttribute('aria-label','Combine condition rules');join.innerHTML='<option value="and">AND</option><option value="or">OR</option>';join.value=item.join;connectors.push(join);join.addEventListener('change',event=>{event.stopPropagation();item.join=join.value;connectors.forEach(other=>other.value=item.join);updateTree();});group.append(join);}
              group.append(treeControls(child,depth+1,()=>{
                item.children.splice(index,1);
                if(item.children.length===1)replaceRule(item,item.children[0]);else rebuildTree();
              }));
            });group.append(ruleActions(item,remove));return group;
          }
          const leaf=makeSection({condition:item,children:[]},false,condition=>{Object.assign(item,condition);updateTree();});
          const sentence=leaf.querySelector('.email-condition-sentence');sentence.querySelector('strong').remove();sentence.lastChild.remove();
          sentence.append(ruleActions(item,remove));sentence.addEventListener('keydown',event=>{if(event.key==='Enter')body.focus();});return sentence;
        }
        expression.append(treeControls(tree));title.replaceWith(expression);
        summary.textContent='Edit the bubbles and AND/OR choices. Grouped rules stay together.';
        explanation.textContent=source.summary;
      }
      if (source.sectionTag === 'for-each') {
        heading.classList.add('email-condition-heading-editable');
        const sentence=document.createElement('div');sentence.className='email-condition-sentence';
        const lead=document.createElement('strong');lead.textContent='FOR EACH';
        const field=document.createElement('select');field.className='email-condition-bubble email-repeat-field';field.setAttribute('aria-label','Repeated variable');field.innerHTML=metadataOptions('',Object.keys(metadataTokens));
        const custom=document.createElement('option');custom.value='__xpath';custom.textContent='Custom XPath / relative path';field.append(custom);
        const customMode=node.repeatExpression !== undefined || source.repeatField===null;
        field.value=customMode?'__xpath':node.repeat ?? node.repeatField ?? source.repeatField;
        const pathInput=document.createElement('input');pathInput.type='text';pathInput.dataset.emailRepeatXpath='';pathInput.setAttribute('aria-label','Repeated XML path');pathInput.placeholder='shelving_location/string';pathInput.value=node.repeatExpression ?? source.rule ?? '';
        const error=document.createElement('span');error.className='email-condition-edit-error';error.setAttribute('role','alert');error.hidden=true;
        const baseSelect=document.createElement('select');baseSelect.dataset.emailRepeatBaseControl='';baseSelect.className='email-condition-bubble';baseSelect.setAttribute('aria-label','Repeat starting point');baseSelect.innerHTML=itemBaseOptions();baseSelect.value=node.repeatBase || '';
        const bubble=document.createElement('span');bubble.className='email-condition-variable-bubble';const caption=document.createElement('span');caption.setAttribute('aria-hidden','true');bubble.append(caption,field);
        const refresh=()=>{caption.textContent=(field.value==='__xpath'?'Custom XPath':metadataTokens[field.value]?.label || 'Variable')+' ▾';field.title=metadataTokens[field.value]?.paths[0] || 'Choose XML items to repeat';pathInput.hidden=field.value!=='__xpath';baseSelect.hidden=field.value==='__xpath';};refresh();
        const update=event=>{
          event.stopPropagation();delete section.dataset.emailRepeatField;delete section.dataset.emailRepeat;delete section.dataset.emailRepeatExpression;
          const path=field.value==='__xpath'?pathInput.value:metadataTokens[field.value]?.paths[0] || '';
          if(field.value==='__xpath'){section.dataset.emailRepeatExpression=path;try{validateXPath(path,'collection');error.hidden=true;}catch(issue){error.textContent=issue.message;error.hidden=false;}}
          else{section.dataset.emailRepeat=field.value;error.hidden=true;}
          if(field.value!=='__xpath' && baseSelect.value)section.dataset.emailRepeatBase=baseSelect.value;else delete section.dataset.emailRepeatBase;
          let code=rule.querySelector('code');if(!code){code=document.createElement('code');rule.append(code);}code.textContent=path;refresh();sync();
        };
        field.addEventListener('change',update);pathInput.addEventListener('input',update);baseSelect.addEventListener('change',update);
        sentence.append(lead,bubble,baseSelect,pathInput,error);sentence.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();body.focus();}});
        title.replaceWith(sentence);summary.textContent='Repeats the message below for each matching XML item. Relative paths start at the current item inside a repeat.';
      }
      if (['choose','otherwise'].includes(source.sectionTag)) {
        const sentence=document.createElement('div');sentence.className='email-condition-sentence';const lead=document.createElement('strong');lead.textContent=source.sectionTag==='choose'?'CHOOSE':'OTHERWISE';
        const bubble=document.createElement('span');bubble.className='email-condition-branch-bubble';bubble.textContent=source.sectionTag==='choose'?'Use the first matching IF below':'No earlier IF matched';
        sentence.append(lead,bubble);title.replaceWith(sentence);
      }
      if (source.sectionTag==='choose') {
        const add=document.createElement('button');add.type='button';add.className='email-add-branch';add.textContent='Add IF branch';
        add.addEventListener('click',()=>{
          const condition={field:'',operator:'',value:''};
          const branch=makeSection({branch:'when',ruleCondition:JSON.parse(JSON.stringify(condition)),children:[{tag:'p',children:[{tag:'br'}]}]},false);
          const otherwise=Array.from(body.children).find(child=>child.dataset.emailBranch==='otherwise' || sourceFragments.get(child.dataset.emailSection)?.sectionTag==='otherwise');
          body.insertBefore(branch,otherwise || null);
          const content=branch.querySelector('[data-email-section-body]');content.focus();const caret=document.createRange();caret.selectNodeContents(content.firstChild);caret.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(caret);savedRange=caret.cloneRange();sync();
        });heading.append(add);
        const fallback=document.createElement('button');fallback.type='button';fallback.className='email-add-branch';fallback.textContent='Add OTHERWISE';
        fallback.hidden=(node.children||[]).some(child=>sectionSource(child)?.sectionTag==='otherwise');
        fallback.addEventListener('click',()=>{
          const branch=makeSection({branch:'otherwise',children:[{tag:'p',children:[{tag:'br'}]}]},false);body.append(branch);fallback.hidden=true;
          const content=branch.querySelector('[data-email-section-body]');content.focus();const caret=document.createRange();caret.selectNodeContents(content.firstChild);caret.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(caret);savedRange=caret.cloneRange();sync();
        });heading.append(fallback);
      }
      const actions=document.createElement('div');actions.className='email-condition-actions';
      if (['if','when'].includes(source.sectionTag)) {
        const bubbles=document.createElement('button');bubbles.type='button';bubbles.textContent='Use value bubbles';bubbles.dataset.emailRuleBubbles='';
        bubbles.addEventListener('click',()=>{
          const saved=readNodes({childNodes:[section]})[0],current=saved.condition || saved.ruleCondition || source.editableCondition;
          let next=blankComparison();
          if(current?.comparison || current?.join || current?.not)next=current;
          else {let test='';try{test=current?compileConditionTree(current):source.rule || '';}catch(_){}const parsed=parseBubbleTree(test,path=>Object.keys(metadataTokens).find(key=>metadataTokens[key].paths.includes(path)));if(parsed)next=parsed;else if(test){bubbles.textContent='Keep XPath: expression is not supported by bubbles';return;}}
          if(saved.section || saved.branch)saved.ruleCondition=next;else saved.condition=next;
          const replacement=makeSection(saved,layoutMode,onEdit);section.replaceWith(replacement);if(onEdit)onEdit(next);else sync();
        });actions.append(bubbles);
        const xpath=document.createElement('button');xpath.type='button';xpath.textContent='Use XPath';xpath.dataset.emailRuleXpath='';
        xpath.addEventListener('click',()=>{
          const saved=readNodes({childNodes:[section]})[0];
          const current=saved.condition || saved.ruleCondition || source.editableCondition;
          let expression='';try{expression=current?compileConditionTree(current):source.rule || '';}catch(_){/* Start incomplete rules with a blank expression. */}
          if(saved.section || saved.branch)saved.ruleCondition={expression};else saved.condition={expression};
          const replacement=makeSection(saved,layoutMode,onEdit);section.replaceWith(replacement);if(onEdit)onEdit({expression});else sync();replacement.querySelector('[data-email-edit-xpath]').focus();
        });actions.append(xpath);
        for (const [action,label] of [['and','Add AND rule'],['or','Add OR rule'],['not','Toggle NOT']]) {
          const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.emailAddRule=action;
          button.addEventListener('click',()=>{
            const saved=readNodes({childNodes:[section]})[0];
            const current=saved.condition || saved.ruleCondition || source.editableCondition || {expression:source.rule || ''};
            const next=action==='not' ? (current.not || {not:current}) : {join:action,children:[current,{field:'',operator:'',value:''}]};
            if(saved.section || saved.branch)saved.ruleCondition=next;else saved.condition=next;
            const replacement=makeSection(saved,layoutMode,onEdit);section.replaceWith(replacement);if(onEdit)onEdit(next);else sync();
          });actions.append(button);
        }
      }
      const remove=document.createElement('button');remove.type='button';remove.className='email-remove-condition';remove.dataset.emailRemoveCondition='';
      remove.textContent=source.sectionTag==='tool'?'Remove item':source.sectionTag==='template'?'Remove block':source.sectionTag==='variable'?'Remove helper':source.sectionTag==='choose'?'Remove choice':source.sectionTag==='when'?'Remove IF branch':source.sectionTag==='otherwise'?'Remove OTHERWISE':source.sectionTag==='for-each'?'Remove repeat':'Remove condition';
      remove.setAttribute('aria-label',remove.textContent);remove.title=remove.textContent+' and its message. Undo restores it.';
      if(onEdit)remove.hidden=true;
      remove.addEventListener('click',()=>{
        const parent=section.parentElement;
        const choice=parent.closest('.email-condition-section');
        const isChoiceBody=parent.hasAttribute('data-email-section-body') && parent.contentEditable==='false';
        const caret=document.createRange();
        if (isChoiceBody) {
          section.remove();caret.setStartAfter(choice);caret.collapse(true);
          const addOtherwise=Array.from(choice.querySelectorAll(':scope > .email-condition-heading .email-add-branch')).find(button=>button.textContent==='Add OTHERWISE');
          if(addOtherwise)addOtherwise.hidden=Array.from(parent.children).some(child=>child.dataset.emailBranch==='otherwise'||sourceFragments.get(child.dataset.emailSection)?.sectionTag==='otherwise');
        } else {
          const paragraph=document.createElement('p');paragraph.append(document.createElement('br'));section.replaceWith(paragraph);caret.selectNodeContents(paragraph);caret.collapse(true);
        }
        editor.focus();const selection=window.getSelection();selection.removeAllRanges();selection.addRange(caret);savedRange=caret.cloneRange();sync();
      });
      actions.append(details,remove);heading.append(actions);
      section.append(heading,rule,body);
      return section;
    }

    function addLinkTextBubble(chip, value, edited, emailAddress = false, linkUrl = false) {
      const input=document.createElement('input');input.type='text';input.className='email-link-display-text';input.setAttribute('aria-label','Link display text');input.title='Edit the text shown for this link';input.placeholder='Display text';input.value=value;
      if (emailAddress) {input.type='email';input.dataset.emailAddressInput='true';input.setAttribute('aria-label','Email address');input.title='Enter the email address';input.placeholder='(Add Email Here)';}
      if (linkUrl) {input.type='url';input.dataset.emailLinkUrlInput='true';input.setAttribute('aria-label','Link URL');input.title='Enter the link URL';input.placeholder='https://example.edu';}
      if(edited)chip.dataset.emailLinkTextEdited='true';
      const size=()=>{input.style.width=Math.min(36,Math.max(emailAddress?18:12,input.value.length+4))+'ch';};size();
      input.addEventListener('input',event=>{event.stopPropagation();chip.dataset.emailLinkTextEdited='true';size();sync();});
      input.addEventListener('change',event=>{event.stopPropagation();chip.dataset.emailLinkTextEdited='true';size();sync();});
      input.addEventListener('keydown',event=>{
        if(event.key==='Enter' || event.key==='Escape') {event.preventDefault();event.stopPropagation();editor.focus();const caret=document.createRange();caret.setStartAfter(chip);caret.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(caret);savedRange=caret.cloneRange();}
      });
      chip.append(document.createTextNode(' '),input);
    }

    function makeNodes(nodes, layoutMode = false) {
      const fragment = document.createDocumentFragment();
      for (const node of nodes) {
        if (typeof node.text === 'string') {
          for (const part of splitAlmaLabels(node.text)) fragment.append(part.label ? makeLabelChip(part.label) : document.createTextNode(part.text));
          continue;
        }
        if (isAlmaLabel(node.label)) { fragment.append(makeLabelChip(node.label)); continue; }
        if (sectionSource(node)?.kind === 'section') { fragment.append(makeSection(node, layoutMode)); continue; }
        if (sourceFragments.has(node.source)) {
          const chip = document.createElement('span');
          const source = sourceFragments.get(node.source);
          if (options.beginnerMode && ['template','section'].includes(source.kind)) {
            fragment.append(protectedBlock(node,source));
            continue;
          }
          chip.className = source.kind === 'metadata' || source.kind === 'link' ? 'email-detail-token' : 'email-source-token';
          if (source.kind === 'link') chip.classList.add('email-imported-link');
          chip.dataset.emailSource = node.source;
          chip.contentEditable = 'false';
          chip.tabIndex=0;
          chip.hidden = source.hidden || !isSourceVisible(source.markup, editorContext);
          chip.textContent = source.kind === 'link' ? 'Download link' : source.label;
          if (source.kind === 'metadata') chip.title = metadataHint([source.path]);
          if(source.kind==='metadata' && /\bdisable-output-escaping\s*=\s*["']yes["']/.test(source.markup)){
            chip.classList.add('email-xml-message-token');
            const title=document.createElement('strong');title.className='email-xml-message-title';title.textContent=source.label+' from XML';
            const explanation=document.createElement('span');explanation.className='email-xml-message-help';explanation.textContent='The sending API supplies this message. Sample content from your XML:';
            const example=document.createElement('span');example.className='email-xml-message-sample';example.dataset.emailXmlMessageSample='';
            const value=sampleValue([source.path]);
            if(value){
              const xml='<notification_data><message>'+escapeXml(value)+'</message></notification_data>';
              const xsl='<xsl:stylesheet xmlns:xsl="'+xslNamespace+'" version="1.0"><xsl:template match="/"><html><body><table><xsl:value-of select="notification_data/message" disable-output-escaping="yes"/></table></body></html></xsl:template></xsl:stylesheet>';
              const markup=buildFallbackPreview(xml,{emailBody:'[]'},xsl,{documentMode:true});
              const preview=new DOMParser().parseFromString(markup,'text/html');
              example.append(...Array.from(preview.body.childNodes).map(child=>document.importNode(child,true)));
              example.addEventListener('click',event=>{if(event.target.closest('a'))event.preventDefault();});
            }else example.textContent='The sample XML has no message. The API can supply it when this letter is sent.';
            const hint=document.createElement('span');hint.className='email-xml-message-help';hint.textContent='Keep this block to use the API message, or delete it and write your own text.';
            chip.replaceChildren(title,explanation,example,hint);
          }
          if (source.kind === 'link') chip.title = metadataHint((source.details || []).filter(detail=>detail.path).map(detail=>detail.path));
          if (source.kind==='link') addLinkTextBubble(chip,typeof node.linkText==='string'?node.linkText:source.linkText,typeof node.linkText==='string');
          for (const detail of ['metadata','link'].includes(source.kind) ? [] : source.details || []) {
            if (source.kind === 'link' && detail.metadata) continue;
            const badge = detail.label ? makeLabelChip(detail.label) : document.createElement('span');
            if (detail.metadata) {
              badge.className = 'email-detail-token';
              badge.contentEditable = 'false';
              badge.textContent = detail.metadata;
              badge.title = detail.path;
            }
            chip.append(document.createTextNode(' '), badge);
          }
          fragment.append(chip);
          continue;
        }
        if (Object.hasOwn(tokenLabels, node.token)) {
          const chip = document.createElement('span');
          chip.className = 'email-detail-token';
          chip.dataset.emailToken = node.token;
          chip.contentEditable = 'false';
          chip.tabIndex=0;
          chip.textContent = options.beginnerMode ? fieldCaption(node.token) : tokenLabels[node.token];
          if (Object.hasOwn(dateTokens,node.token)) {
            chip.textContent = dateTokenCaption(node.token);
            chip.classList.add('email-date-token');
            chip.title = "Alma's current date when the letter is generated";
          }
          if (node.token === 'alma-logo') {
            chip.classList.add('email-logo-token');
            chip.title = 'Logo configured in Alma';
          }
          if (node.token === 'shipping-label' || node.token === 'return-label') {
            chip.classList.add('email-address-label-token');
            chip.title = node.token === 'shipping-label' ? 'Return to the owning library; ship to the borrowing library' : 'Return to the borrowing library; ship to the owning library';
          }
          if (node.token === 'hosted-image') {
            chip.classList.add('email-image-token');
            addLinkTextBubble(chip,node.src ?? '',false,false,true);
            const input = chip.querySelector('input');
            input.dataset.emailImageUrlInput = 'true';
            input.setAttribute('aria-label','Image URL');
            input.title = 'Enter the hosted image URL';
            input.placeholder = 'https://example.edu/image.png';
          }
          if (Object.hasOwn(barcodeTokens,node.token)) {
            chip.classList.add('email-barcode-token');
            chip.title = barcodeTokens[node.token].src;
          }
          if (Object.hasOwn(linkTokens,node.token) || node.token==='department-email' || node.token==='custom-link') {
            chip.classList.add('email-imported-link');
            if (node.token==='department-email') addLinkTextBubble(chip,node.emailAddress ?? '',false,true);
            else if (node.token==='custom-link') {
              addLinkTextBubble(chip,node.href ?? '',false,false,true);
              addLinkTextBubble(chip,node.linkText ?? '',false);
            }
            else addLinkTextBubble(chip,typeof node.linkText==='string'?node.linkText:editorContext.downloadLinkText || 'View Digital Item',typeof node.linkText==='string');
          }
          if (metadataTokens[node.token] || miscTokens[node.token]) chip.title = metadataHint((metadataTokens[node.token] || miscTokens[node.token]).paths);
          fragment.append(chip);
          continue;
        }
        if (!allowedTags.has(node.tag)) continue;
        const isLayout = node.tag === 'table' ? Boolean(node.layout) : layoutMode;
        const projected = ['html','body'].includes(node.tag) || isLayout && ['table','thead','tbody','tfoot','tr','td','th'].includes(node.tag);
        const element = document.createElement(projected ? 'div' : node.tag);
        if (sourceFragments.get(node.originalElement)?.kind === 'element') element.dataset.emailOriginalElement = node.originalElement;
        if (projected) { element.dataset.emailLayoutTag = node.tag; element.className = 'email-layout-' + node.tag; }
        if (node.tag === 'a' && safeLink(node.href)) element.setAttribute('href', safeLink(node.href));
        const style = serializeTextStyle(node.style, node.tag);
        if (style) element.setAttribute('style', style);
        element.append(makeNodes(node.children || [], isLayout));
        // A bare flex-cell is cloned by the browser on Enter, creating a new
        // column. Give inline cell contents a normal paragraph editing host.
        if (projected && ['td','th'].includes(node.tag)) {
          const contents = Array.from(element.childNodes);
          let paragraph = null;
          for (const child of contents) {
            const block = child.nodeType === 1 && ['P','DIV','SECTION','UL','OL','TABLE','BLOCKQUOTE','H1','H2','H3','H4','H5','H6','PRE','HR'].includes(child.tagName);
            if (block) { paragraph = null; continue; }
            if (!paragraph) { paragraph = document.createElement('p'); paragraph.dataset.emailLayoutParagraph = 'true'; element.insertBefore(paragraph,child); }
            paragraph.append(child);
          }
          if (!element.childNodes.length) { const p = document.createElement('p'); p.dataset.emailEmptyCellPlaceholder='true';p.append(document.createElement('br')); element.append(p); }
        }
        fragment.append(element);
      }
      return fragment;
    }

    function readNodes(parent, allowTokens = true) {
      return Array.from(parent.childNodes).flatMap(node => {
        if (node.nodeType === 3) return splitAlmaLabels(node.nodeValue);
        if (node.nodeType !== 1) return [];
        if (allowTokens && simpleSections.has(node)) return [simpleSections.get(node)()];
        if(node.dataset.emailEmptyCellPlaceholder && !node.style.cssText && node.childNodes.length===1 && node.firstChild.nodeName==='BR' && node.parentElement?.querySelectorAll(':scope > p').length===1)return [];
        if (node.dataset.emailLayoutParagraph && !node.style.cssText && node.parentElement?.querySelectorAll(':scope > p').length === 1) return readNodes(node, allowTokens);
        if(node.dataset.emailTool){try{return allowTokens?[JSON.parse(node.dataset.emailTool)]:[];}catch(_){return [];}}
        if (['choose','when','otherwise'].includes(node.dataset.emailBranch) || node.hasAttribute('data-email-block') || node.hasAttribute('data-email-helper') || node.hasAttribute('data-email-condition') || node.hasAttribute('data-email-repeat') || node.hasAttribute('data-email-repeat-expression') || sourceFragments.get(node.dataset.emailSection)?.kind === 'section') {
          const body = Array.from(node.children).find(child=>child.hasAttribute('data-email-section-body'));
          let identity = node.dataset.emailBranch ? {branch:node.dataset.emailBranch} : {section:node.dataset.emailSection};
          if (node.hasAttribute('data-email-condition')) {
            try { identity = {condition:JSON.parse(node.dataset.emailCondition)}; } catch (_) { return []; }
            if (!conditionSource(identity.condition)) return [];
          }
          if (node.dataset.emailRuleCondition) {try {identity.ruleCondition=JSON.parse(node.dataset.emailRuleCondition);} catch (_) {return [];}}
          if (node.dataset.emailRepeatField) identity.repeatField=node.dataset.emailRepeatField;
          if (node.hasAttribute('data-email-repeat')) identity={repeat:node.dataset.emailRepeat};
          if (node.hasAttribute('data-email-repeat-expression')) identity={repeatExpression:node.dataset.emailRepeatExpression};
          if (node.dataset.emailRepeatBase)identity.repeatBase=node.dataset.emailRepeatBase;
          if (node.dataset.emailHelper){try{identity={helper:JSON.parse(node.dataset.emailHelper)};}catch(_){return [];}}
          if(node.dataset.emailBlock){try{identity={block:JSON.parse(node.dataset.emailBlock)};}catch(_){return [];}}
          if(node.dataset.emailOriginalTool)identity.originalTool=node.dataset.emailOriginalTool;
          return allowTokens ? [{...identity,children:body ? readNodes(body,allowTokens) : []}] : body ? readNodes(body,false) : [];
        }
        if (node.hasAttribute('data-email-condition-chrome')) return [];
        if (allowTokens && isAlmaLabel(node.dataset.emailLabel)) return [{label: node.dataset.emailLabel}];
        if (allowTokens && sourceFragments.has(node.dataset.emailSource)) return [{source: node.dataset.emailSource,...(node.dataset.emailLinkTextEdited ? {linkText:node.querySelector('.email-link-display-text').value} : {})}];
        if (allowTokens && node.dataset.emailToken==='department-email') return [{token:'department-email',emailAddress:node.querySelector('[data-email-address-input]').value}];
        if (allowTokens && node.dataset.emailToken==='hosted-image') return [{token:'hosted-image',src:node.querySelector('[data-email-image-url-input]').value}];
        if (allowTokens && node.dataset.emailToken==='custom-link') return [{token:'custom-link',href:node.querySelector('[data-email-link-url-input]').value,linkText:node.querySelector('.email-link-display-text:not([data-email-link-url-input])').value}];
        if (allowTokens && Object.hasOwn(tokenLabels, node.dataset.emailToken)) return [{ token: node.dataset.emailToken,...(node.dataset.emailLinkTextEdited ? {linkText:node.querySelector('.email-link-display-text').value} : {}) }];
        let tag = node.dataset.emailLayoutTag || node.tagName.toLowerCase();
        if (['script', 'style', 'iframe', 'object', 'svg', 'math', 'template'].includes(tag)) return [];
        const originalTag = tag;
        tag = ({ b: 'strong', i: 'em', strike: 's', del: 's', font: 'span' })[tag] || tag;
        const children = readNodes(node, allowTokens);
        if (!allowedTags.has(tag)) return children;
        const style = sanitizeTextStyle({
          padding: node.style.padding,
          border: node.style.borderStyle === 'none' ? 'none' : node.style.border,
          textAlign: node.style.textAlign || node.getAttribute('align'),
          color: node.style.color || (originalTag === 'font' ? node.getAttribute('color') : ''),
          backgroundColor: node.style.backgroundColor,
          fontSize: node.style.fontSize || (originalTag === 'font' ? fontSizes[node.getAttribute('size')] : '')
        }, tag);
        return [{ tag, ...(sourceFragments.get(node.dataset.emailOriginalElement)?.kind === 'element' ? {originalElement:node.dataset.emailOriginalElement} : {}), ...(node.dataset.emailLayoutTag === 'table' ? {layout:true} : {}), ...(tag === 'a' ? { href: safeLink(node.getAttribute('href')) } : {}),
          ...(Object.keys(style).length ? { style } : {}), children }];
      });
    }

    function rememberSelection() {
      const selection = window.getSelection();
      if (!selection.rangeCount || !editor.contains(selection.getRangeAt(0).commonAncestorContainer)) return;
      const anchor = selection.getRangeAt(0).startContainer;
      if ((anchor.nodeType === 1 ? anchor : anchor.parentElement)?.closest('[data-email-condition-chrome]')) return;
      savedRange = selection.getRangeAt(0).cloneRange();
      if (history[historyIndex]?.value === field.value) history[historyIndex].selection = captureSelection();
      group.querySelectorAll('[data-email-command][aria-pressed]').forEach(button => {
        button.setAttribute('aria-pressed', String(document.queryCommandState(button.dataset.emailCommand)));
      });
      const activeTable = (savedRange.startContainer.nodeType === 1 ? savedRange.startContainer : savedRange.startContainer.parentElement).closest('table');
      group.querySelectorAll('[data-email-table-border]').forEach(button => { button.disabled = !activeTable; });
      const fontSize = String(document.queryCommandValue('fontSize'));
      if (fontSizes[fontSize]) group.querySelector('[data-email-font-size]').value = fontSize;
      for (const command of Object.keys(selectedColors)) {
        const color = normalizeColor(document.queryCommandValue(command));
        if (color) updateColorControl(command, color);
      }
    }

    function focusSelection() {
      editor.focus();
      const selection = window.getSelection();
      if (!savedRange || !editor.contains(savedRange.commonAncestorContainer)) {
        savedRange = document.createRange();
        savedRange.selectNodeContents(editor);
        savedRange.collapse(false);
      }
      // Browsers can leave a collapsed caret just outside a paragraph after
      // replacing its text. Keep inserted details on that paragraph's line.
      if (savedRange.collapsed && savedRange.startContainer === editor) {
        const previous = editor.childNodes[savedRange.startOffset - 1];
        const following = editor.childNodes[savedRange.startOffset];
        const isTextBlock = node => node?.nodeType === 1 && ['P', 'DIV', 'LI'].includes(node.tagName);
        const block = isTextBlock(previous) ? previous : isTextBlock(following) ? following : null;
        if (block) {
          savedRange.selectNodeContents(block);
          savedRange.collapse(block === following);
        }
      }
      const anchor = savedRange.startContainer.nodeType === 1
        ? savedRange.startContainer : savedRange.startContainer.parentElement;
      const chip = anchor?.closest('[data-email-source]') || anchor?.closest('[data-email-token], [data-email-label]');
      if (chip && editor.contains(chip)) {
        savedRange.setStartAfter(chip);
        savedRange.collapse(true);
      }
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }

    function normalizeLabelChips() {
      const walker = document.createTreeWalker(editor, 4);
      const textNodes = [];
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (node.parentElement.closest('[contenteditable]')?.getAttribute('contenteditable') !== 'false' && /@@[a-zA-Z0-9_ .-]+@@/.test(node.nodeValue)) textNodes.push(node);
      }
      if (!textNodes.length) return;
      const selection = window.getSelection();
      const range = selection.rangeCount && editor.contains(selection.getRangeAt(0).commonAncestorContainer) ? selection.getRangeAt(0).cloneRange() : null;
      let start = range && {node: range.startContainer, offset: range.startOffset};
      let end = range && {node: range.endContainer, offset: range.endOffset};
      for (const node of textNodes) {
        const fragment = document.createDocumentFragment();
        const parts = splitAlmaLabels(node.nodeValue).map(part => ({part, node: part.label ? makeLabelChip(part.label) : document.createTextNode(part.text)}));
        const trailing = document.createTextNode('');
        parts.forEach(part => fragment.append(part.node)); fragment.append(trailing);
        function locate(offset) {
          let position = 0;
          for (const item of parts) {
            const length = item.part.label ? item.part.label.length + 4 : item.part.text.length;
            if (offset < position + length) return item.part.label ? {after: item.node} : {node: item.node, offset: Math.max(0, offset - position)};
            position += length;
          }
          return {node: trailing, offset: 0};
        }
        if (start?.node === node) start = locate(start.offset);
        if (end?.node === node) end = locate(end.offset);
        node.replaceWith(fragment);
      }
      if (range) {
        const restored = document.createRange();
        const set = (point, isStart) => point.after ? restored[isStart ? 'setStartAfter' : 'setEndAfter'](point.after) : restored[isStart ? 'setStart' : 'setEnd'](point.node, point.offset);
        set(start, true); set(end, false);
        selection.removeAllRanges(); selection.addRange(restored);
      }
    }

    function sync() {
      normalizeLabelChips();
      const nodes=readNodes(editor);
      if(refreshDefinedHelpers(nodes)){
        activeAssets=captureAssets();
        for(const select of editor.querySelectorAll('[data-email-value-field], [data-email-edit-condition-field]')){const value=select.value;select.innerHTML=conditionVariableOptions();select.value=value;}
        group.querySelector('.email-metadata-tools').innerHTML=metadataTools();
      }
      const definitions=blockDefinitions(nodes);
      for(const select of editor.querySelectorAll('[data-email-block-select]')){const value=select.value;const markup='<option value="">Choose reusable block</option>'+Array.from(definitions.keys()).map(name=>'<option value="'+escapeAttribute(name)+'">'+escapeText(name)+'</option>').join('');if(select.innerHTML!==markup){select.innerHTML=markup;select.value=value;}}
      field.value = JSON.stringify([...(omittedRegions.header || omittedRegions.footer ? [{omitTemplateRegions:{...omittedRegions}}] : []),...nodes]);
      if (field.value !== history[historyIndex]?.value || activeAssets !== history[historyIndex]?.assets) {
        history = history.slice(0, historyIndex + 1);
        history.push({ value: field.value, selection: captureSelection(), assets:activeAssets });
        if (history.length > 100) history.shift();
        historyIndex = history.length - 1;
      }
      editor.removeAttribute('aria-invalid');
      field.dispatchEvent(new Event('input', { bubbles: true }));
      updateHistoryButtons();
      rememberSelection();
    }

    function insertFragment(fragment) {
      const holder = document.createElement('div');
      holder.append(fragment);
      focusSelection();
      document.execCommand('insertHTML', false, holder.innerHTML);
      sync();
    }

    function reset() {
      clearAtomicSelection();
      const unchanged = Boolean(getUnchangedTemplate({emailBody:field.value}));
      refreshDefinedHelpers(parseBody(field.value));
      editor.replaceChildren(makeNodes(parseBody(field.value)));
      if (unchanged) unchangedBodies.get(sourceTemplate).add(JSON.stringify(readNodes(editor)));
      omittedRegions=templateOmissions(field.value);showRegions(sourceTemplate);
      savedRange = null;
      linkControls.hidden = true;
      linkInput.value = '';
      linkError.hidden = true;
      editor.removeAttribute('aria-invalid');
      editor.setAttribute('aria-describedby', group.querySelector('[id$="email-message-help"]').id);
      const bodyError = group.querySelector('.field-error');
      if (bodyError) { bodyError.hidden = true; bodyError.textContent = ''; }
      activeAssets=captureAssets();
      history = [{ value: field.value, selection: null, assets:activeAssets }];
      historyIndex = 0;
      group.querySelector('[data-email-font-size]').value = '3';
      closeColorPalettes();
      group.querySelector('[data-email-table-panel]').hidden = true;
      editor.classList.add('show-table-guides');
      group.querySelector('[data-email-table-guides]').setAttribute('aria-pressed', 'true');
      group.querySelectorAll('[data-email-table-border]').forEach(button => { button.disabled = true; });
      updateColorControl('foreColor', '#242424');
      updateColorControl('hiliteColor', '#fff176');
      updateHistoryButtons();
    }

    field.value = field.value || defaultEmailBody;
    resetEditor = reset;
    setupColorPalettes();
    reset();
    field.addEventListener('focus', () => editor.focus());
    editor.addEventListener('input', sync);
    const atomicSelector='[data-email-source],[data-email-token],[data-email-label],.email-condition-section,[data-email-template-region]';
    function clearAtomicSelection() {selectedAtomic?.classList.remove('email-atomic-selected');selectedAtomic=null;}
    function selectAtomic(atom) {
      clearAtomicSelection();selectedAtomic=atom;atom.classList.add('email-atomic-selected');atom.focus();
      const range=document.createRange();range.selectNode(atom);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
    }
    function placeCaret(range) {
      const anchor=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement;
      (anchor.closest('[contenteditable="true"]') || editor).focus();
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);savedRange=range.cloneRange();
    }
    function removeAtomic(atom,backward) {
      clearAtomicSelection();
      if(atom.matches('[data-email-template-region]')) {
        atom.querySelector('[data-email-remove-region]').click();
        const caret=document.createRange();caret.selectNodeContents(editor);caret.collapse(atom.dataset.emailTemplateRegion==='header');placeCaret(caret);rememberSelection();return;
      }
      if(atom.matches('.email-condition-section')) {atom.querySelector(':scope > .email-condition-heading [data-email-remove-condition]').click();return;}
      const caret=document.createRange();caret.selectNode(atom);caret.deleteContents();caret.collapse(true);
      if(!editor.childNodes.length){const p=document.createElement('p');p.append(document.createElement('br'));editor.append(p);caret.selectNodeContents(p);caret.collapse(true);}
      placeCaret(caret);sync();
    }
    function adjacentAtomic(range,backward) {
      const anchor=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement;
      const host=anchor.closest('[contenteditable="true"]');
      if(!host || !editor.contains(host) && host!==editor)return null;
      const inside=anchor.closest('[data-email-source],[data-email-token],[data-email-label]');if(inside)return inside;
      const units=[];
      function visit(node) {
        if(node.nodeType===3){if(node.nodeValue.length && !/^[\u200b\ufeff]*$/.test(node.nodeValue))units.push({node});return;}
        if(node.nodeType!==1 || node.hidden)return;
        if(node.matches(atomicSelector)){units.push({node,atomic:true});return;}
        if(node.tagName==='BR'){if(node.parentNode.childNodes.length!==1)units.push({node});return;}
        for(const child of node.childNodes)visit(child);
      }
      for(const child of host.childNodes)visit(child);
      if(range.startContainer.nodeType===3 && ((backward && range.startOffset>0)||(!backward && range.startOffset<range.startContainer.length)))return null;
      const ordered=backward?units.slice().reverse():units;
      for(const unit of ordered){
        const unitRange=document.createRange();unitRange.selectNode(unit.node);
        const comparison=unitRange.compareBoundaryPoints(backward?Range.END_TO_END:Range.START_TO_START,range);
        if(backward?comparison<=0:comparison>=0)return unit.atomic?unit.node:null;
      }
      if(host!==editor) {
        if(!host.textContent.trim() && !host.querySelector(atomicSelector))return host.closest('.email-condition-section');
        return null;
      }
      const region=group.querySelector('[data-email-template-region="'+(backward?'header':'footer')+'"]');return region && !region.hidden?region:null;
    }
    function keyboardDelete(event,backward) {
      if(event.defaultPrevented || event.isComposing)return;
      const target=event.target;
      if(target.closest('input,textarea,select,button'))return;
      if(selectedAtomic?.isConnected && (target===selectedAtomic || selectedAtomic.contains(target))){event.preventDefault();removeAtomic(selectedAtomic,backward);return;}
      const selection=window.getSelection();if(!selection.rangeCount)return;
      const range=selection.getRangeAt(0).cloneRange();
      if(range.collapsed){if(!editor.contains(range.startContainer))return;const atom=adjacentAtomic(range,backward);if(atom){event.preventDefault();removeAtomic(atom,backward);}return;}
      const start=range.startContainer.nodeType===1?range.startContainer:range.startContainer.parentElement;
      const end=range.endContainer.nodeType===1?range.endContainer:range.endContainer.parentElement;
      const startRegion=start.closest('[data-email-template-region]'),endRegion=end.closest('[data-email-template-region]');
      if((!editor.contains(start) && !startRegion)||(!editor.contains(end) && !endRegion))return;
      if(startRegion && startRegion===endRegion){event.preventDefault();removeAtomic(startRegion,backward);return;}
      event.preventDefault();clearAtomicSelection();
      for(const region of group.querySelectorAll('[data-email-template-region]'))if(!region.hidden && range.intersectsNode(region))omittedRegions[region.dataset.emailTemplateRegion]=true;
      if(!editor.contains(range.startContainer))range.setStart(editor,0);
      if(!editor.contains(range.endContainer))range.setEnd(editor,editor.childNodes.length);
      const startHeading=start.closest('.email-condition-heading'),endHeading=end.closest('.email-condition-heading');
      if(startHeading)range.setStartBefore(startHeading.parentElement);if(endHeading)range.setEndAfter(endHeading.parentElement);
      // An inline bubble is always one item, even when a drag selects part of its caption.
      for(const atom of editor.querySelectorAll('[data-email-source],[data-email-token],[data-email-label]')){
        if(atom.contains(range.startContainer))range.setStartBefore(atom);
        if(atom.contains(range.endContainer))range.setEndAfter(atom);
      }
      range.deleteContents();range.collapse(true);
      if(!editor.childNodes.length){const p=document.createElement('p');p.append(document.createElement('br'));editor.append(p);range.selectNodeContents(p);range.collapse(true);}
      showRegions(sourceTemplate);placeCaret(range);sync();
    }
    group.addEventListener('pointerdown',event=>{
      clearAtomicSelection();if(event.target.closest('input,textarea,select,button,a'))return;
      const atom=event.target.closest(atomicSelector);if(!atom)return;
      if(atom.matches('.email-condition-section')){const heading=event.target.closest('.email-condition-heading');if(!heading || heading.parentElement!==atom)return;}
      event.preventDefault();selectAtomic(atom);
    });
    group.addEventListener('focusin',event=>{
      if(event.target.matches(atomicSelector)){clearAtomicSelection();selectedAtomic=event.target;selectedAtomic.classList.add('email-atomic-selected');}
      else if(!selectedAtomic?.contains(event.target))clearAtomicSelection();
    });
    group.addEventListener('keydown',event=>{
      if(event.defaultPrevented)return;
      if((event.ctrlKey||event.metaKey) && event.target.closest('[data-email-template-region]') && ['z','y'].includes(event.key.toLowerCase())){event.preventDefault();clearAtomicSelection();restoreHistory(event.key.toLowerCase()==='y'||event.shiftKey?1:-1);return;}
      if(['Backspace','Delete'].includes(event.key) && !event.altKey && !event.ctrlKey && !event.metaKey){keyboardDelete(event,event.key==='Backspace');return;}
      if(selectedAtomic && ['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Escape'].includes(event.key)){
        const atom=selectedAtomic;clearAtomicSelection();if(event.target.closest('input,textarea,select,button'))return;
        event.preventDefault();const caret=document.createRange();
        if(atom.matches('[data-email-template-region]')){caret.selectNodeContents(editor);caret.collapse(atom.dataset.emailTemplateRegion==='header');}
        else {if(['ArrowLeft','ArrowUp'].includes(event.key))caret.setStartBefore(atom);else caret.setStartAfter(atom);caret.collapse(true);}
        placeCaret(caret);
      }
    });
    editor.addEventListener('beforeinput',event=>{if(['deleteContentBackward','deleteContentForward'].includes(event.inputType))keyboardDelete(event,event.inputType==='deleteContentBackward');});
    editor.addEventListener('keydown', event => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === 'z' || key === 'y') {
        event.preventDefault();
        restoreHistory(key === 'y' || event.shiftKey ? 1 : -1);
      }
    });
    editor.addEventListener('beforeinput', event => {
      if (event.inputType === 'historyUndo' || event.inputType === 'historyRedo') {
        event.preventDefault();
        restoreHistory(event.inputType === 'historyUndo' ? -1 : 1);
      }
    });
    document.addEventListener('selectionchange', rememberSelection);
    group.querySelectorAll('[data-email-command], [data-email-insert], [data-email-link], [data-email-color-trigger], [data-email-table], [data-email-table-border], [data-email-table-guides]').forEach(button => {
      button.addEventListener('mousedown', event => event.preventDefault());
    });
    function runCommand(command, value = null) {
      if (command === 'undo' || command === 'redo') { restoreHistory(command === 'undo' ? -1 : 1); return; }
      focusSelection();
      document.execCommand('styleWithCSS', false, false);
      if (command === 'removeHighlight') document.execCommand('hiliteColor', false, 'transparent');
      else document.execCommand(command, false, value);
      sync();
    }
    group.querySelectorAll('[data-email-command]').forEach(button => button.addEventListener('click', () => runCommand(button.dataset.emailCommand)));
    group.querySelectorAll('[data-email-remove-region]').forEach(button=>button.addEventListener('click',()=>{
      omittedRegions[button.dataset.emailRemoveRegion]=true;
      showRegions(sourceTemplate);sync();
      group.querySelector('[data-email-command="undo"]').focus();
    }));
    group.querySelector('[data-email-alma-default]').addEventListener('click',()=>{
      if(!almaDefaultAssets)return;
      if (options.toolbarSourceUploads) {
        toolbarUploadEpoch++;
        group.querySelector('[data-email-toolbar-upload-status]').hidden = true;
        group.querySelector('[data-email-toolbar-upload-error]').hidden = true;
      }
      if(history[historyIndex])history[historyIndex].assets=captureAssets();
      sourceTemplate=almaDefaultAssets.xsl;
      sessionXsl=!options.requireUploadedSources && sourceTemplate===originalAssets.xsl ? '' : sourceTemplate;
      usingAlmaDefault=!options.requireUploadedSources;
      sourceFragments.clear();almaDefaultAssets.fragments.forEach((value,key)=>sourceFragments.set(key,value));
      const fields=discoverFields(sampleXml);
      Object.assign(metadataTokens,almaDefaultAssets.metadata,fields);availableMetadataKeys=Object.keys(fields);
      for(const [key,value] of Object.entries(metadataTokens))tokenLabels[key]=value.label;
      group.querySelector('.email-metadata-tools').innerHTML=metadataTools();
      field.value=almaDefaultAssets.body;omittedRegions=templateOmissions(field.value);
      editor.replaceChildren(makeNodes(parseBody(field.value)));savedRange=null;
      unchangedBodies.get(sourceTemplate)?.add(JSON.stringify(readNodes(editor)));
      closeColorPalettes();linkControls.hidden=true;group.querySelector('[data-email-table-panel]').hidden=true;
      showRegions(sourceTemplate);syncSourceControls();activeAssets=captureAssets();
      editor.focus();const caret=document.createRange();caret.selectNodeContents(editor);caret.collapse(true);const selection=window.getSelection();selection.removeAllRanges();selection.addRange(caret);savedRange=caret.cloneRange();sync();
    });
    group.querySelector('[data-email-clear-message]').addEventListener('click', () => {
      closeColorPalettes(); linkControls.hidden=true; group.querySelector('[data-email-table-panel]').hidden=true;
      editor.replaceChildren(makeNodes([{tag:'p',children:[{tag:'br'}]}]));
      editor.focus();const range=document.createRange();range.selectNodeContents(editor.firstChild);range.collapse(true);
      const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);savedRange=range.cloneRange();
      sync();
    });

    const tablePanel = group.querySelector('[data-email-table-panel]');
    group.querySelector('[data-email-table]').addEventListener('click', () => {
      rememberSelection();
      tablePanel.hidden = !tablePanel.hidden;
      if (!tablePanel.hidden) tablePanel.querySelector('[data-email-table-rows]').focus();
    });
    group.querySelector('[data-email-cancel-table]').addEventListener('click', () => { tablePanel.hidden = true; focusSelection(); });
    group.querySelector('[data-email-insert-table]').addEventListener('click', () => {
      const rows = Number(tablePanel.querySelector('[data-email-table-rows]').value);
      const columns = Number(tablePanel.querySelector('[data-email-table-columns]').value);
      const valid = value => Number.isInteger(value) && value >= 1 && value <= 10;
      const error = tablePanel.querySelector('[data-email-table-error]');
      error.hidden = valid(rows) && valid(columns);
      if (!error.hidden) return;
      const table = { tag: 'table', children: [{ tag: 'tbody', children: Array.from({length: rows}, () => ({ tag: 'tr', children: Array.from({length: columns}, () => ({ tag: 'td', children: [{tag: 'br'}] })) })) }] };
      insertFragment(makeNodes([table, {tag: 'p', children: [{tag: 'br'}]}]));
      tablePanel.hidden = true;
    });
    tablePanel.addEventListener('keydown', event => {
      if (event.key === 'Enter' && event.target.tagName === 'INPUT') { event.preventDefault(); group.querySelector('[data-email-insert-table]').click(); }
      if (event.key === 'Escape') { event.preventDefault(); tablePanel.hidden = true; focusSelection(); }
    });
    group.querySelector('[data-email-table-guides]').addEventListener('click', event => {
      const visible = editor.classList.toggle('show-table-guides');
      event.currentTarget.setAttribute('aria-pressed', String(visible));
    });
    group.querySelectorAll('[data-email-table-border]').forEach(button => button.addEventListener('click', () => {
      focusSelection();
      const node = savedRange.startContainer.nodeType === 1 ? savedRange.startContainer : savedRange.startContainer.parentElement;
      const table = node.closest('table');
      if (!table || !editor.contains(table)) return;
      [table, ...table.querySelectorAll('td, th')].forEach(cell => { cell.style.border = button.dataset.emailTableBorder === 'show' ? '1px solid #687582' : 'none'; });
      sync();
    }));
    group.addEventListener('mousedown', event => { if (event.target.closest('[data-email-add-condition]')) event.preventDefault(); });
    group.addEventListener('click', event => {
      const insertButton=event.target.closest('[data-email-add-condition]');
      if (!insertButton) return;
      const condition = {field:'',operator:options.beginnerMode ? 'notEmpty' : '',value:''};
      const blank=()=>[{tag:'p',children:[{tag:'br'}]}];
      const kind=insertButton.dataset.emailAddCondition;
      if(kind==='spacer'){insertFragment(makeNodes(blank()));return;}
      const node=kind==='computed'?{computed:{value:{field:''}}}:kind==='image'?{dynamicImage:{value:{text:''},attributes:{alt:'Image'}}}:kind==='block'?{block:{name:'',parameters:[]},children:blank()}:kind==='call'?{blockCall:{name:'',args:[]}}:kind==='helper'?{helper:{name:'',mode:'value',value:{field:''}},children:blank()}:kind==='choose' ? {branch:'choose',children:[{branch:'when',ruleCondition:condition,children:blank()},{branch:'otherwise',children:blank()}]} : kind==='repeat' ? {repeat:'',children:blank()} : {condition:kind==='visual'?blankComparison():kind==='xpath'?{expression:''}:condition,children:blank()};
      const section = makeSection(node, false);
      focusSelection();
      const selection = window.getSelection();
      const range = selection.getRangeAt(0); range.collapse(false);
      const anchor = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const editable = anchor.closest('[contenteditable]');
      if (editable?.contentEditable === 'false') range.setStartAfter(editable.closest('.email-condition-section') || editable);
      const paragraph = anchor.closest('p');
      if (paragraph && editor.contains(paragraph) && editable?.contentEditable !== 'false') {
        const tail = range.cloneRange(); tail.setEnd(paragraph,paragraph.childNodes.length);
        const trailing = paragraph.cloneNode(false); trailing.append(tail.extractContents());
        paragraph.after(section,trailing);
      } else range.insertNode(section);
      if(['helper','computed','image','block','call'].includes(kind)){range.setStartAfter(section);range.collapse(true);selection.removeAllRanges();selection.addRange(range);savedRange=range.cloneRange();sync();section.querySelector('[data-email-helper-name], [data-email-block-name], [data-email-block-select], [data-email-value-kind]')?.focus();return;}
      const body = section.querySelector('[data-email-section-body][contenteditable="true"]'); body.focus();
      range.selectNodeContents(body.firstChild); range.collapse(true);
      selection.removeAllRanges(); selection.addRange(range); savedRange = range.cloneRange();
      sync();
      section.querySelector('[data-email-edit-condition-field]')?.focus();
    });
    group.querySelector('[data-email-font-size]').addEventListener('change', event => runCommand('fontSize', event.target.value));
    group.addEventListener('click', event => {
      const button = event.target.closest('[data-email-insert], [data-email-insert-selected], [data-insert-label]');
      if (!button || !group.contains(button)) return;
      const token = button.hasAttribute('data-email-insert-selected') ? group.querySelector('[data-email-metadata-field]').value : button.dataset.emailInsert;
      const label = button.dataset.insertLabel;
      if (!Object.hasOwn(tokenLabels, token) && !isAlmaLabel(label)) return;
      focusSelection();
      const selection = window.getSelection();
      const range = selection.getRangeAt(0);
      const fragment = makeNodes([label ? {label} : {token}]);
      const end = fragment.lastChild;
      range.deleteContents();
      range.insertNode(fragment);
      range.setStartAfter(end);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      savedRange = range.cloneRange();
      sync();
    });
    group.querySelector('[data-email-link]').addEventListener('click', () => {
      linkControls.hidden = false;
      linkError.hidden = true;
      linkInput.focus();
    });
    group.querySelector('[data-email-cancel-link]').addEventListener('click', () => {
      linkControls.hidden = true;
      linkInput.value = '';
      focusSelection();
    });
    group.querySelector('[data-email-apply-link]').addEventListener('click', () => {
      const url = safeLink(linkInput.value);
      if (!url) { linkError.hidden = false; linkInput.focus(); return; }
      focusSelection();
      if (window.getSelection().isCollapsed) {
        insertFragment(makeNodes([{ tag: 'a', href: url, children: [{ text: url }] }]));
      } else {
        document.execCommand('createLink', false, url);
        sync();
      }
      linkControls.hidden = true;
      linkInput.value = '';
    });
    editor.addEventListener('paste', event => {
      if (event.target.closest('input,textarea')) return;
      event.preventDefault();
      const html = event.clipboardData.getData('text/html');
      if (html) {
        const template = document.createElement('template');
        template.innerHTML = html;
        insertFragment(makeNodes(readNodes(template.content, false)));
      } else {
        const lines = event.clipboardData.getData('text/plain').split(/\r?\n/);
        insertFragment(makeNodes(lines.flatMap((text, index) => [...(index ? [{ tag: 'br' }] : []), { text }])));
      }
    });
    const sourceQuestion = mount.querySelector(`[data-email-source-question][data-letter-question="${options.letterId}"]`);
    function showRegions(source) {
      if (options.beginnerMode) {
        const labels = new Set(splitAlmaLabels(source + '\n' + (almaDefaultAssets?.xsl || '')).map(node => node.label).filter(Boolean));
        const buttons = [...labels].sort().map(label => {
          const button = document.createElement('button');
          button.type = 'button';
          button.dataset.insertLabel = label;
          button.textContent = almaLabelCaption(label);
          return button;
        });
        const labelList = group.querySelector('[data-delivery-labels]');
        labelList.replaceChildren(...buttons);
        labelList.closest('details').hidden = buttons.length === 0;
      }
      const regions = detectTemplateRegions(source);
      for (const region of ['header','footer']) group.querySelector(`[data-email-template-region="${region}"]`).hidden = !regions[region] || omittedRegions[region];
    }
    refreshSourceUi = ({replaceBody = true} = {}) => {
      refreshDefinedHelpers(parseBody(replaceBody?defaultEmailBody:field.value));
      const metadata = group.querySelector('.email-metadata-tools');
      metadata.innerHTML = metadataTools();
      group.querySelector('.email-condition-tools').innerHTML = conditionTools();
      if (replaceBody) field.value = defaultEmailBody;
      if (replaceBody || options.requireUploadedSources) reset();
      showRegions(sourceTemplate);
      field.dispatchEvent(new Event('input', {bubbles: true}));
    };
    if (sourceQuestion) {
      const choice = sourceQuestion.querySelector('[data-email-use-sources]');
      const inputs = sourceQuestion.querySelector('[data-email-source-inputs]');
      const status = sourceQuestion.querySelector('[data-email-source-status]');
      const error = sourceQuestion.querySelector('[data-email-source-error]');
      if (options.requireUploadedSources) {
        const change = group.querySelector('[data-email-change-sources]');
        const cancel = sourceQuestion.querySelector('[data-email-cancel-sources]');
        function switchUploadStep(editingSources) {
          syncSourceControls();
          sourceQuestion.querySelectorAll('[data-email-source-file]').forEach(input => { input.value = ''; });
          cancel.hidden = !editingSources;
          sourceQuestion.querySelector('[data-email-replace-hint]').hidden = !editingSources;
          sourceChoiceSubmitted = !editingSources;
          syncSourceStep(selectedSourceLetter());
          if (editingSources) sourceQuestion.querySelector('[data-email-source-file]').focus();
          else editor.focus();
        }
        change.addEventListener('click', () => {
          change.closest('details').open = false;
          switchUploadStep(true);
        });
        cancel.addEventListener('click', () => switchUploadStep(false));
      }
      for (const fileInput of sourceQuestion.querySelectorAll('[data-email-source-file]')) {
        fileInput.addEventListener('change', async () => {
          const file = fileInput.files?.[0];
          if (!file) return;
          const textarea = sourceQuestion.querySelector(fileInput.dataset.emailSourceFile === 'xsl' ? '[data-email-existing-xsl]' : '[data-email-existing-xml]');
          const previous = textarea.value;
          sourceQuestion.dataset.emailFilesPending = String(Number(sourceQuestion.dataset.emailFilesPending || 0) + 1);
          error.hidden = true;
          try {
            const content = await file.text();
            if (fileInput.files?.[0] !== file || textarea.value !== previous) return;
            textarea.value = content;
            textarea.dispatchEvent(new Event('input', {bubbles:true}));
            status.textContent = file.name + ' loaded.';
            status.hidden = false;
          } catch (_) { error.textContent = 'The selected file could not be read. Try again or paste its contents.'; error.hidden = false; }
          finally { sourceQuestion.dataset.emailFilesPending = String(Math.max(0, Number(sourceQuestion.dataset.emailFilesPending) - 1)); }
        });
      }
      choice.addEventListener('change', () => {
        inputs.hidden = choice.value !== 'yes';
        choice.setAttribute('aria-expanded', String(!inputs.hidden));
        error.hidden = true;
        if (choice.value === 'no') {
          applySessionSources('', '');
          status.textContent = 'Using the default XSL and XML for this letter.';
          status.hidden = true;
          sourceQuestion.dispatchEvent(new Event('email-sources-applied', {bubbles: true}));
        }
      });
      sourceQuestion.querySelector('[data-email-apply-sources]').addEventListener('click', () => {
        try {
          if (Number(sourceQuestion.dataset.emailFilesPending || 0)) throw new Error('Please wait for the selected files to finish loading.');
          const xsl = sourceQuestion.querySelector('[data-email-existing-xsl]').value;
          const xml = sourceQuestion.querySelector('[data-email-existing-xml]').value;
          if (!options.requireUploadedSources || !sessionXsl || xsl.trim() !== sessionXsl || xml.trim() !== sessionXml) {
            applySessionSources(xsl, xml, {preserveBody:options.requireUploadedSources});
          }
          error.hidden = true;
          status.hidden = false;
          status.textContent = (sessionXsl ? 'Existing XSL' : 'Default XSL') + ' and ' + (sessionXml ? 'existing XML' : 'default XML') + ' are active for this letter.';
          sourceQuestion.dispatchEvent(new Event('email-sources-applied', {bubbles: true}));
        } catch (issue) { error.textContent = issue.message; error.hidden = false; }
      });
    }
    if (options.toolbarSourceUploads) {
      const status = group.querySelector('[data-email-toolbar-upload-status]');
      const error = group.querySelector('[data-email-toolbar-upload-error]');
      for (const kind of ['xsl','xml']) {
        const picker = group.querySelector('[data-email-toolbar-file="' + kind + '"]');
        group.querySelector('[data-email-toolbar-upload="' + kind + '"]').addEventListener('click', () => picker.click());
        picker.addEventListener('change', async () => {
          const file = picker.files?.[0];
          if (!file) return;
          const epoch = toolbarUploadEpoch;
          toolbarUploadsPending++;
          error.hidden = true;status.hidden = false;status.textContent = 'Loading ' + file.name + '…';
          mount.dispatchEvent(new Event('letter-setup-changed',{bubbles:true}));
          try {
            const content = await file.text();
            if (epoch !== toolbarUploadEpoch || picker.files?.[0] !== file) return;
            if (!content.trim()) throw new Error('The selected file is empty. Your current sources have not changed.');
            applySessionSources(kind === 'xsl' ? content : sessionXsl, kind === 'xml' ? content : sessionXml, {preserveBody:kind === 'xml'});
            status.textContent = file.name + ' loaded.';
            group.dispatchEvent(new Event('email-sources-applied',{bubbles:true}));
          } catch (issue) {
            if (epoch === toolbarUploadEpoch) {status.hidden = true;error.textContent = issue.message;error.hidden = false;}
          } finally {toolbarUploadsPending--;picker.value = '';}
        });
      }
    }
    // Keep dragged HTML outside the editor; paste uses the formatting allowlist.
    editor.addEventListener('drop', event => event.preventDefault());
    if (helpers.loadTemplateSource && defaultTemplateFile) {
      helpers.loadTemplateSource(defaultTemplateFile).then(source => {
        const regions = detectTemplateRegions(sourceTemplate || source);
        for (const region of ['header', 'footer']) {
          group.querySelector(`[data-email-template-region="${region}"]`).hidden = !regions[region] || omittedRegions[region];
        }
      }).catch(error => console.error('Unable to load the original email structure.', error));
    }
  }
  const previewIncludeTemplates = options.previewIncludeTemplates || "";

  function buildFallbackPreview(xmlText, state, xslText, {documentMode=false} = {}) {
    if (!state.emailBody) return '';
    const parser = new DOMParser();
    const xml = parser.parseFromString(xmlText, 'application/xml');
    const actualSource = xslText || (sourceTemplate && !Object.hasOwn(options, 'defaultEmailBody') ? applyEmailBodyToTemplate(sourceTemplate, state) : '');
    const blueprint = parser.parseFromString(applyTemplateRegions(actualSource || `<preview xmlns:xsl="${xslNamespace}">${previewIncludeTemplates}<content><xsl:call-template name="head"/><div class="messageArea"><div class="messageBody">${renderEmailBody(state.emailBody, state)}</div></div><xsl:call-template name="lastFooter"/></content></preview>`, state), 'application/xml');
    if (xml.querySelector('parsererror') || blueprint.querySelector('parsererror')) throw new Error('The letter XSL or sample XML is invalid.');
    const includes = parser.parseFromString(`<includes xmlns:xsl="${xslNamespace}">${previewIncludeTemplates}</includes>`, 'application/xml');
    const templates = [...Array.from(blueprint.getElementsByTagNameNS(xslNamespace, 'template')), ...Array.from(includes.getElementsByTagNameNS(xslNamespace, 'template'))];
    const globals = Array.from(blueprint.documentElement.children).filter(node => node.namespaceURI === xslNamespace && ['variable','param'].includes(node.localName));
    const previewDocument=documentMode?document.implementation.createHTMLDocument('Letter preview'):null;
    const output = previewDocument?previewDocument.body:document.createElement('div');
    if(!documentMode){output.style.fontFamily = 'Arial, sans-serif';output.style.color = '#333333';}
    let steps = 0;
    const literal = value => value.includes("'") ? 'concat(' + value.split("'").map(part => "'" + part + "'").join(',"\'",') + ')' : "'" + value + "'";
    function nodePath(node) {
      if (node.nodeType === 9) return '/';
      if (node.nodeType === 2) {const attributes=Array.from(node.ownerElement.attributes).filter(item=>item.namespaceURI!=='http://www.w3.org/2000/xmlns/');return nodePath(node.ownerElement) + '/@*[' + (attributes.indexOf(node)+1) + ']';}
      const parent=node.parentNode;
      return (parent.nodeType===9?'':nodePath(parent)) + '/node()[' + (Array.from(parent.childNodes).indexOf(node)+1) + ']';
    }
    function scopeLiteral(value) {
      if (typeof value === 'boolean') return value?'true()':'false()';
      if (typeof value === 'number') return Number.isFinite(value)?String(value):"number('NaN')";
      if (value?.nodes) return value.nodes.length ? '(' + value.nodes.map(nodePath).join(' | ') + ')' : '/node()[false()]';
      return literal(String(value));
    }
    function expand(expression, scope) {
      let bracketDepth=0;
      const positioned=expression.replace(/('[^']*'|"[^"]*")|\[|\]|\b(position|last)\(\s*\)/g,(match,quoted,fn)=>{
        if(quoted)return match;
        if(match==='['){bracketDepth++;return match;}if(match===']'){bracketDepth--;return match;}
        return bracketDepth?match:String(scope[fn==='position'?'__position':'__size'] || 1);
      });
      return positioned.replace(/('[^']*'|"[^"]*")|\$([\w.-]+)/g, (match,quoted,name) => {
        if (quoted) return match;
        if (!Object.hasOwn(scope, name)) throw new Error('Unresolved XSL variable: ' + name);
        return scopeLiteral(scope[name]);
      });
    }
    function captureValue(expression, context, scope) {
      const result=xml.evaluate(expand(expression,scope),context,null,XPathResult.ANY_TYPE,null);
      if (result.resultType===XPathResult.STRING_TYPE) return result.stringValue;
      if (result.resultType===XPathResult.BOOLEAN_TYPE) return result.booleanValue;
      if (result.resultType===XPathResult.NUMBER_TYPE) return result.numberValue;
      const nodes=[];let node;while((node=result.iterateNext())){nodes.push(node);if(nodes.length>10000)throw new Error('Too many XML items in a preview variable.');}return {nodes};
    }
    function evaluate(expression, context, scope, type = XPathResult.STRING_TYPE) {
      const result = xml.evaluate(expand(expression,scope), context, null, type, null);
      return type === XPathResult.BOOLEAN_TYPE ? result.booleanValue : type === XPathResult.ORDERED_NODE_SNAPSHOT_TYPE ? result : result.stringValue;
    }
    function attributeValue(value,context,scope) {
      let result='';
      for(let index=0;index<value.length;index++) {
        const char=value[index];
        if((char==='{' || char==='}') && value[index+1]===char){result+=char;index++;continue;}
        if(char!=='{'){result+=char;continue;}
        let end=index+1,quote='';
        for(;end<value.length;end++){const current=value[end];if(quote){if(current===quote)quote='';}else if(current==="'" || current==='"')quote=current;else if(current==='}')break;}
        if(end===value.length)throw new Error('An attribute expression has no closing brace.');
        result+=evaluate(value.slice(index+1,end),context,scope);index=end;
      }
      return result;
    }
    function safePreviewImage(value) {
      const url=String(value || '').trim();
      return safeImageUrl(url) || (/^cid:[\w.@+-]+$/i.test(url) || /^[\w.@+-]+\.(?:png|jpe?g|gif|svg|webp)$/i.test(url) ? url : '');
    }
    function setPreviewAttribute(element,name,value) {
      if(name==='src'){const url=safePreviewImage(value);if(url)element.setAttribute(name,url);}
      else if(name==='href'){const url=safeLink(value);if(url)element.setAttribute(name,url);}
      else if(['style','class','alt','title','width','height','lang',...(documentMode?['id','dir','media','type','border','cellpadding','cellspacing','colspan','rowspan','align','valign','bgcolor','color','size','face','role','scope','nowrap','start','reversed']:[])].includes(name))element.setAttribute(name,value);
    }
    function appendHtmlValue(parent,value) {
      // Template contents stay inert while unsafe nodes/attributes are removed.
      // Parsing into a live range can start image handlers before sanitization.
      const template=document.createElement('template');template.innerHTML=value;
      const fragment=template.content;
      function safeCopy(node,target){
        if(node.nodeType===3){target.append(document.createTextNode(node.nodeValue));return;}
        if(node.nodeType!==1)return;
        const tag=node.localName.toLowerCase();
        if(['script','style','iframe','object','embed','link','meta','base','form','input','button'].includes(tag))return;
        if(!allowedTags.has(tag)&&!previewDocumentTags.has(tag)){for(const child of node.childNodes)safeCopy(child,target);return;}
        const copy=document.createElement(tag);for(const attribute of node.attributes)setPreviewAttribute(copy,attribute.name,attribute.value);
        for(const child of node.childNodes)safeCopy(child,copy);target.append(copy);
      }
      for(const node of fragment.childNodes)safeCopy(node,parent);
    }
    function appendChildren(host, source, context = xml, inherited = {}, depth = 0) {
      if (depth > 40) throw new Error('Template nesting exceeds the preview limit.');
      const scope = {...inherited};
      for (const node of source.childNodes) {
        const parent=documentMode && host===previewDocument.documentElement && node.namespaceURI!==xslNamespace?previewDocument.body:host;
        if (++steps > 10000) throw new Error('The sample exceeds the preview limit.');
        if (node.nodeType === 3) { if (/[^\t\n\r ]/.test(node.nodeValue)) parent.append(document.createTextNode(node.nodeValue)); continue; }
        if (node.nodeType !== 1) continue;
        const append = (target = parent, branch = node, ctx = context) => appendChildren(target, branch, ctx, scope, depth + 1);
        if (node.namespaceURI === xslNamespace) {
          const name = node.localName;
          if (name === 'text') parent.append(document.createTextNode(node.textContent));
          else if (name === 'value-of') {const value=evaluate(node.getAttribute('select'), context, scope);if(node.getAttribute('disable-output-escaping')==='yes')appendHtmlValue(parent,value);else parent.append(document.createTextNode(value));}
          else if (name === 'element') {
            const tag=attributeValue(node.getAttribute('name')||'',context,scope).toLowerCase();
            if(!allowedTags.has(tag)&&!(documentMode&&previewDocumentTags.has(tag)))throw new Error('Unsupported dynamic HTML element: '+tag);
            const element=document.createElement(tag);append(element);parent.append(element);
          }
          else if (name === 'if') { if (evaluate(node.getAttribute('test'), context, scope, XPathResult.BOOLEAN_TYPE)) append(); }
          else if (name === 'choose') {
            const branch = Array.from(node.children).find(child => child.localName === 'otherwise' || evaluate(child.getAttribute('test'), context, scope, XPathResult.BOOLEAN_TYPE));
            if (branch) append(parent, branch);
          } else if (name === 'for-each') {
            const matches = evaluate(node.getAttribute('select'), context, scope, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE);
            for (let index = 0; index < matches.snapshotLength; index++) appendChildren(parent,node,matches.snapshotItem(index),{...scope,__position:index+1,__size:matches.snapshotLength},depth+1);
          } else if (name === 'variable' || name === 'param') {
            if (name === 'param' && Object.hasOwn(scope, node.getAttribute('name'))) continue;
            if(node.hasAttribute('select'))scope[node.getAttribute('name')]=captureValue(node.getAttribute('select'),context,scope);
            else {const value=document.createElement('span');append(value);scope[node.getAttribute('name')]=value.textContent;}
          } else if (name === 'attribute') {
            const value = document.createElement('span'); append(value);
            setPreviewAttribute(parent,node.getAttribute('name'),value.textContent);
          } else if (name === 'call-template') {
            const templateName = node.getAttribute('name');
            const template = templates.find(item => item.getAttribute('name') === templateName);
            if (template) {
              const args = {...scope};
              for (const parameter of node.children) if (parameter.localName === 'with-param') args[parameter.getAttribute('name')] = parameter.hasAttribute('select') ? captureValue(parameter.getAttribute('select'), context, scope) : parameter.textContent;
              appendChildren(parent, template, context, args, depth + 1);
            } else if (/^(head|header|letterHeader|lastFooter|footer|letterFooter)$/.test(templateName)) {
              const header = /^(head|header|letterHeader)$/.test(templateName);
              const region = document.createElement('div');
              region.className = header ? 'letter-header' : 'letter-footer';
              region.style.cssText = header ? 'background:#eee;padding:16px;font-size:24px;font-weight:bold' : 'background:#444;color:white;padding:12px;text-align:center;font-weight:bold';
              region.textContent = evaluate(header ? 'notification_data/general_data/letter_name' : 'notification_data/organization_unit/name', xml, scope);
              parent.append(region);
            } else if (!['generalStyle','bodyStyleCss'].includes(templateName)) throw new Error('The sample preview needs the included template: ' + templateName);
          } else throw new Error('The sample preview does not support xsl:' + name + '. The original XSL is preserved in the generated code.');
          continue;
        }
        if(documentMode && ['html','head','body'].includes(node.localName)){
          const target=node.localName==='html'?previewDocument.documentElement:node.localName==='head'?previewDocument.head:previewDocument.body;
          for(const attr of node.attributes)setPreviewAttribute(target,attr.name,attributeValue(attr.value,context,scope));
          appendChildren(target,node,context,scope,depth+1);continue;
        }
        if(documentMode && node.localName==='style'){
          const style=previewDocument.createElement('style');for(const attr of node.attributes)if(['media','type','id'].includes(attr.name))style.setAttribute(attr.name,attr.value);append(style);parent.append(style);continue;
        }
        if(documentMode && node.localName==='title'){previewDocument.title=node.textContent;continue;}
        if (['html','body'].includes(node.localName)) { append(); continue; }
        if (node.localName === 'head') continue;
        if (node.localName === 'img') {
          const image = document.createElement('img');
          for(const attribute of node.attributes)setPreviewAttribute(image,attribute.name,attributeValue(attribute.value,context,scope));
          append(image);
          if(image.hasAttribute('src')){if(!documentMode)image.style.maxWidth='100%';if(!image.hasAttribute('alt'))image.setAttribute('alt','Image');parent.append(image);}
          continue;
        }
        const tag=documentMode?node.localName:({b:'strong',i:'em',font:'span',center:'div'})[node.localName] || node.localName;
        if (!allowedTags.has(tag) && !(documentMode && previewDocumentTags.has(tag))) continue;
        const element = document.createElement(tag);
        for (const attribute of node.attributes) setPreviewAttribute(element,attribute.name,attributeValue(attribute.value,context,scope));
        if(!documentMode && node.localName==='font'){if(fontSizes[node.getAttribute('size')])element.style.fontSize=fontSizes[node.getAttribute('size')];if(node.getAttribute('color'))element.style.color=node.getAttribute('color');}
        if(!documentMode && node.localName==='center')element.style.textAlign='center';
        append(element);
        parent.append(element);
      }
    }
    try {
      const scope = {};
      for (const node of globals) scope[node.getAttribute('name')] = node.hasAttribute('select') ? captureValue(node.getAttribute('select'), xml, scope) : node.textContent;
      const root = templates.find(node => node.getAttribute('match') === '/') || blueprint.querySelector('content');
      if (!root) throw new Error('No root template was found.');
      appendChildren(output, root, xml, scope);
    } catch (error) {
      output.replaceChildren();
      const notice = document.createElement('p');
      notice.textContent = 'Preview unavailable: ' + error.message;
      output.append(notice);
    }
    return documentMode?previewDocument.documentElement.outerHTML:output.outerHTML;
  }


  function composeQuestions(markup, editorTemplate) {
    let html = editorTemplate.replace(/__LETTER_ID__/g, options.letterId);
    if (!options.beginnerMode) html = html.replace(/<aside data-delivery-tools\b[\s\S]*?<\/aside>/, '');
    if (options.requireUploadedSources) html = html.replace(/<button\b[^>]*data-email-alma-default[^>]*>[\s\S]*?<\/button>/,
      '<button type="button" data-email-alma-default title="Restore the last uploaded template. Undo restores your edits.">Restore Uploaded XSL</button>'
      + '<button type="button" data-email-change-sources>Change XSL or XML</button>');
    if (options.toolbarSourceUploads) html = html.replace(/(<button\b[^>]*data-email-alma-default[^>]*>[\s\S]*?<\/button>)/, '$1'
      + '<button type="button" class="email-toolbar-upload-button" data-email-toolbar-upload="xsl">Upload XSL</button>'
      + '<input type="file" hidden data-email-toolbar-file="xsl" accept=".xsl,.xslt,.xml,.txt" aria-label="Upload XSL file">'
      + '<button type="button" class="email-toolbar-upload-button" data-email-toolbar-upload="xml">Upload XML</button>'
      + '<input type="file" hidden data-email-toolbar-file="xml" accept=".xml,.txt" aria-label="Upload XML file">'
      + '<p data-email-toolbar-upload-status role="status" hidden></p><p data-email-toolbar-upload-error role="alert" hidden></p>');
    const miscInserts = options.beginnerMode ? ['alma-logo','hosted-image']
      : [...Object.keys(miscTokens), 'alma-logo', 'hosted-image', 'shipping-label', 'return-label'];
    const linkInserts = options.beginnerMode ? options.downloadInserts || [] : Object.keys(options.linkTokens || {});
    const tools = [
      ['email-metadata-tools', 'Insert metadata', Object.keys(metadataTokens)],
      ['email-misc-tools', 'Insert misc.', miscInserts],
      ['email-link-tools', 'Insert links', [...linkInserts, 'department-email', 'custom-link']],
      ['email-barcode-tools', 'Insert barcodes', Object.keys(barcodeTokens)],
      ['email-date-tools', 'Insert dates', Object.keys(dateTokens)]
    ];
    for (const [className, title, tokens] of tools) {
      const pattern = new RegExp('(<div class="email-editor-tokens ' + className + '"[^>]*>)[\\s\\S]*?</div>');
      if (className === 'email-metadata-tools') {
        html = html.replace(pattern, (_, opening) => opening + metadataTools() + '</div>');
        continue;
      }
      html = html.replace(pattern, (_, opening) => opening + (className === 'email-metadata-tools' && !options.metadataTokens ? '<label class="email-field-search">Find an XML field<input type="search" data-email-field-search placeholder="Search name or XML path"></label>' : '') + '\n      <h3 class="email-tools-heading">' + title + '</h3>\n' + tokens.map(token => '      <button type="button" data-email-insert="' + token + '" title="' + escapeXml((metadataTokens[token]?.paths || miscTokens[token]?.paths || []).join(' or ')) + '">' + escapeXml(miscTokens[token]?.label || tokenLabels[token]) + '</button>').join('\n') + '\n    </div>');
    }
    html = html.replace('<div class="email-condition-tools" role="group" aria-label="Insert condition"></div>', () => '<div class="email-condition-tools" role="group" aria-label="Insert condition">' + conditionTools() + '</div>');
    // IDs belong to an editor instance, including all accessibility references.
    html = html.replace(/email-(?:message-label|message-help|link-error|text-color-palette|highlight-color-palette)/g, id => options.letterId + '--' + id);
    if (markup.includes('<template data-letter-questions>')) {
      html = `<div class="field-wide email-editor-step" data-email-editor-step="${options.letterId}" role="region" aria-label="Edit email message" tabindex="-1" hidden>${html}</div>`;
    }
    return markup.replace(/(<template data-letter-questions>)/, '$1' + sourceQuestions()).replace('<div data-email-editor></div>', () => html);
  }

  return {
    beginnerMode: Boolean(options.beginnerMode),
    previewFormat: 'email',
    buildPreviewDocument(xmlText,state,xslText){return buildFallbackPreview(xmlText,state,xslText,{documentMode:true});},
    stateFields: ['emailBody'],
    trimFields: [],
    dependentFields: [],
    refreshFields: [],
    liveFields: [],
    sampleChangeFields: [],
    syncQuestions(state) { syncSourceStep(state.letterType); },
    handleFormSubmit,
    validateState: validateMessage,
    initializeQuestions,
    setEditorContext,
    isSourceVisible,
    resetQuestions({restoreSources = false} = {}) {
      toolbarUploadEpoch++;
      if (restoreSources && originalAssets) applySessionSources('', '', {restoreDefaults:true});
      if (emailEditor) {
        const field = emailEditor.closest('fieldset').querySelector('[name="emailBody"]');
        field.value = defaultEmailBody;
        if (restoreSources) {
          const question = emailEditor.closest('form').querySelector(`[data-email-source-question][data-letter-question="${options.letterId}"]`);
          if (question) {
            question.querySelector('[data-email-use-sources]').value = options.requireUploadedSources ? 'yes' : 'no';
            question.querySelector('[data-email-use-sources]').setAttribute('aria-expanded', String(Boolean(options.requireUploadedSources)));
            question.querySelector('[data-email-source-inputs]').hidden = !options.requireUploadedSources;
            question.querySelectorAll('[data-email-source-file]').forEach(input => { input.value = ''; });
            question.querySelectorAll('textarea').forEach(input => { input.value = ''; });
            question.querySelector('[data-email-source-status]').textContent = 'Using the default XSL and XML for this letter.';
            question.querySelector('[data-email-source-status]').hidden = true;
            question.querySelector('[data-email-source-error]').hidden = true;
          }
        }
      }
      resetEditor?.();
      if (emailEditor && options.toolbarSourceUploads) {
        const group = emailEditor.closest('fieldset');
        group.querySelectorAll('[data-email-toolbar-file]').forEach(input => {input.value='';});
        group.querySelector('[data-email-toolbar-upload-status]').hidden = true;
        group.querySelector('[data-email-toolbar-upload-error]').hidden = true;
      }
      sourceChoiceSubmitted = false;
      if (sourceChoiceMount) {
        const question = sourceChoiceMount.querySelector(sourceQuestionSelector);
        if (question) {
          if (options.requireUploadedSources && emailEditor) {
            question.querySelector('[data-email-cancel-sources]').hidden = true;
            question.querySelector('[data-email-replace-hint]').hidden = true;
          }
          question.querySelector('[data-email-use-sources]').value = options.requireUploadedSources ? 'yes' : 'no';
          question.querySelector('[data-email-use-sources]').setAttribute('aria-expanded', String(Boolean(options.requireUploadedSources)));
          question.querySelector('[data-email-source-inputs]').hidden = !options.requireUploadedSources;
        }
        syncSourceStep(selectedSourceLetter());
      }
    },
    getValidationTarget(name) {
      if (name === 'incompleteCondition') {
        const rule = emailEditor.querySelector('.delivery-condition:not([hidden]) > .email-condition-heading:has([role="alert"]:not([hidden]))');
        const field = rule?.querySelector('[data-email-edit-condition-field]');
        return field?.value ? rule.querySelector('[data-email-edit-condition-value]') : field;
      }
      return name === 'emailBody' ? emailEditor : null;
    },
    get defaultEmailBody() { return defaultEmailBody; },
    getUnchangedTemplate,
    prepareEditorAssets,
    applySessionSources,
    getSessionTemplate() { return sessionXsl || null; },
    isUsingAlmaDefault() { return usingAlmaDefault; },
    getSessionSampleXml() { return sessionXml || null; },
    discoverFields,
    splitAlmaLabels,
    almaLabelCaption,
    importDefaultBody,
    sourceCaption,
    applyEmailBodyToTemplate,
    applyTemplateRegions,
    applyTemplateReplacements: applyEmailBodyToTemplate,
    metadataTokens,
    miscTokens,
    sanitizeTextStyle,
    fontSizes,
    colorPalette,
    colorPaletteGroups,
    normalizeColor,
    renderEmailBody,
    buildFallbackPreview,
    previewIncludeTemplates,
    detectTemplateRegions,
    composeQuestions,
    validateMessage
  };
  }
  function cleanNamespaces(source) {
    if (typeof DOMParser === 'undefined') return source;
    const xml = new DOMParser().parseFromString(source, 'application/xml');
    if (xml.querySelector('parsererror')) return source;
    let changed = false;
    for (const node of Array.from(xml.getElementsByTagName('*'))) {
      if (!node.parentElement) continue;
      for (const attribute of Array.from(node.attributes)) {
        if (attribute.namespaceURI !== 'http://www.w3.org/2000/xmlns/') continue;
        const prefix = attribute.name === 'xmlns' ? null : attribute.localName;
        if (node.parentElement.lookupNamespaceURI(prefix) === attribute.value) {
          node.removeAttributeNode(attribute);
          changed = true;
        }
      }
    }
    return changed ? new XMLSerializer().serializeToString(xml) : source;
  }

  // Indent element-only XSL content. Literal mixed text and preserved-space
  // regions stay byte-for-byte intact so code formatting cannot alter the email.
  function formatXsl(source) {
    const root = {children: []}, stack = [root];
    let offset = 0;
    while (offset < source.length) {
      if (source[offset] !== '<') {
        const next = source.indexOf('<', offset);
        const end = next < 0 ? source.length : next;
        stack[stack.length - 1].children.push(source.slice(offset, end));
        offset = end;
        continue;
      }
      const start = offset;
      const terminator = source.startsWith('<!--', start) ? '-->' : source.startsWith('<![CDATA[', start) ? ']]>' : source.startsWith('<?', start) ? '?>' : null;
      if (terminator) {
        const end = source.indexOf(terminator, start + 2);
        if (end < 0) return source;
        offset = end + terminator.length;
      } else {
        let quote = '', brackets = 0;
        offset++;
        for (; offset < source.length; offset++) {
          const character = source[offset];
          if (quote) { if (character === quote) quote = ''; }
          else if (character === '"' || character === "'") quote = character;
          else if (character === '[') brackets++;
          else if (character === ']') brackets--;
          else if (character === '>' && !brackets) { offset++; break; }
        }
        if (source[offset - 1] !== '>') return source;
      }
      const markup = source.slice(start, offset);
      const closing = markup.match(/^<\/([\w:.-]+)\s*>$/);
      if (closing) {
        if (stack.length === 1 || stack[stack.length - 1].name !== closing[1]) return source;
        const node = stack.pop();
        node.close = markup;
        node.raw = source.slice(node.start, offset);
      } else if (/^<[\w:.-]+(?:\s|\/?>)/.test(markup)) {
        const node = {name: markup.match(/^<([\w:.-]+)/)[1], open: markup, close: '', children: [], start, raw: markup};
        stack[stack.length - 1].children.push(node);
        if (!/\/\s*>$/.test(markup)) stack.push(node);
      } else stack[stack.length - 1].children.push(markup);
    }
    if (stack.length !== 1) return source;
    function format(node, depth) {
      const indent = '  '.repeat(depth);
      if (typeof node === 'string') return indent + node;
      const hasLiteralText = node.children.some(child => typeof child === 'string' && (child.trim() && !child.startsWith('<!--') && !child.startsWith('<?')));
      if (depth > 150 || !node.children.some(child => typeof child !== 'string') || hasLiteralText || /(?:^|:)text$/.test(node.name) || /\bxml:space\s*=\s*(['"])preserve\1/.test(node.open)) return indent + node.raw;
      return indent + node.open + '\n' + node.children.filter(child => typeof child !== 'string' || child.trim()).map(child => format(child, depth + 1)).join('\n') + '\n' + indent + node.close;
    }
    return root.children.filter(node => typeof node !== 'string' || node.trim()).map(node => format(node, 0)).join('\n');
  }
  // Saved letters share one setup and preview implementation; their modules
  // only name the source files and the XML samples they make available.
  function registerSavedLetter({id, name, code, template, samples, previewFormat='print', beginnerMode=false, requireUploadedSources=false, fieldNames, describeSource}) {
    const folder='./letters/'+id+'/', templateFile=folder+template;
    const previewTemplates=[
      '<xsl:template name="generalStyle"><style>body {font-family:Arial,sans-serif;}</style></xsl:template>',
      '<xsl:template name="bodyStyleCss">font-family:Arial,sans-serif;</xsl:template>',
      '<xsl:template name="head"><div style="background:#eee;padding:16px;"><strong><xsl:value-of select="notification_data/general_data/letter_name"/></strong></div></xsl:template>',
      '<xsl:template name="lastFooter"><div style="background:#444;color:white;padding:12px;text-align:center;"><xsl:value-of select="notification_data/organization_unit/name"/></div></xsl:template>',
      ...['header','letterHeader'].map(name=>'<xsl:template name="'+name+'"><xsl:call-template name="head"/></xsl:template>'),
      ...['footer','letterFooter'].map(name=>'<xsl:template name="'+name+'"><xsl:call-template name="lastFooter"/></xsl:template>'),
      '<xsl:template name="salutation"><p>Hello <xsl:value-of select="notification_data/user_for_printing/first_name | notification_data/receivers/receiver[1]/user/first_name"/>,</p></xsl:template>',
      '<xsl:template name="toWhomIsConcerned"><p><xsl:value-of select="notification_data/user_for_printing/name | notification_data/receivers/receiver[1]/user/name"/></p></xsl:template>',
      '<xsl:template name="mainTableStyleCss">border-collapse:collapse;</xsl:template>',
      ...['senderReceiver','mailReason','recordTitle','listStyleCss'].map(name=>'<xsl:template name="'+name+'"/>')
    ];
    const editor=create({
      letterId:id, defaultTemplateFile:templateFile, previewIncludeTemplates:previewTemplates.join(''),
      beginnerMode, requireUploadedSources, toolbarSourceUploads:beginnerMode && !requireUploadedSources, describeSource,
      fieldNames:beginnerMode ? {
        ...fieldNames,
        'xml-notification_data-user_for_printing-first_name':'Patron First Name',
        'xml-notification_data-user_for_printing-last_name':'Patron Last Name',
        'xml-notification_data-organization_unit-name':'Library Name',
        'xml-notification_data-general_data-letter_name':'Letter Name',
        'xml-notification_data-general_data-current_date':'Current Date'
      } : undefined
    });
    const previewSamples=Object.fromEntries(samples.map(([key,label,file])=>[key,{label,file:folder+file}]));
    window.letterModules=window.letterModules || {};
    window.letterModules[id]={
      ...editor,previewFormat,requiresSourceUpload:requireUploadedSources,
      get defaultEmailBody(){return editor.defaultEmailBody;},
      definition:{code,shortName:name,almaLetter:requireUploadedSources ? 'Uploaded Letter' : name,chunks:['shell','real-template-file'],templateFile},
      previewSamples,
      getAllowedPreviewSamples(){return Object.keys(previewSamples);},
      getPreviewSampleLabel(key){const sample=previewSamples[key];return sample?{text:sample.label,ariaLabel:'Preview '+sample.label+' XML'}:null;},
      validateState(state){
        if (requireUploadedSources && (!editor.getSessionTemplate() || !editor.getSessionSampleXml())) {
          return {fields:['existingXsl','existingXml'],message:'Upload or paste both XSL and XML to open the editor.'};
        }
        return editor.validateMessage(state);
      },
      buildPreviewSafeXsl(source){
        const existing=new Set(Array.from(source.matchAll(/<xsl:template\b[^>]*\bname\s*=\s*["']([^"']+)["']/g),match=>match[1]));
        const missing=previewTemplates.filter(template=>!existing.has(template.match(/name="([^"]+)"/)[1])).join('');
        return source.replace(/<xsl:(?:include|import)\b[^>]*\/\>\s*/g,'').replace(/(<xsl:(?:stylesheet|transform)\b[^>]*>)/,(_,opening)=>opening+missing);
      }
    };
    return window.letterModules[id];
  }
  window.EmailEditor = { create, formatXsl, cleanNamespaces, registerSavedLetter };
}());
