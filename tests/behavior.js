const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const projectRoot = path.resolve(__dirname, '..');
const fixturePath = path.join(__dirname, 'fixtures', 'letter-output-hashes.json');
const formFixturePath = path.join(__dirname, 'fixtures', 'letter-form-signatures.json');

// Execute the real app functions without registering browser event handlers.
// Generator-only checks use an empty DOM; state checks supply the actual form controls.
function loadGenerator(sourceRoot = projectRoot, formHarness = null, configureModules = null) {
  const element = {
    value: '',
    elements: { letterType: { value: '' } },
    querySelectorAll() { return []; }
  };
  const context = vm.createContext({
    console,
    document: formHarness?.document || {
      querySelector() { return element; },
      querySelectorAll() { return []; }
    },
    window: {},
    async fetch(relativePath) {
      const filePath = path.resolve(sourceRoot, relativePath.split('?')[0]);
      assert(filePath.startsWith(sourceRoot + path.sep), 'Fixture fetch must stay inside the project');
      return { ok: true, async text() { return fs.readFileSync(filePath, 'utf8'); } };
    }
  });
  vm.runInContext(fs.readFileSync(path.join(sourceRoot, 'shared/email-editor.js'), 'utf8'), context);
  for (const entry of fs.readdirSync(path.join(sourceRoot, 'letters'), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const modulePath = path.join(sourceRoot, 'letters', entry.name, 'letter-module.js');
    if (fs.existsSync(modulePath)) {
      vm.runInContext(fs.readFileSync(modulePath, 'utf8'), context, { filename: modulePath });
    }
  }
  configureModules?.(context.window.letterModules);
  const appPath = path.join(sourceRoot, 'app.js');
  const source = fs.readFileSync(appPath, 'utf8');
  const eventWiringStart = source.indexOf("\nform.addEventListener('submit'");
  assert(eventWiringStart > 0, 'Cannot locate the app event wiring boundary');
  vm.runInContext(source.slice(0, eventWiringStart), context, { filename: appPath });
  return context;
}


function readQuestions(letterId) {
  const markup = fs.readFileSync(path.join(projectRoot, 'letters', letterId, 'questions.html'), 'utf8');
  if (!markup.includes('data-email-editor')) return markup;
  const context = vm.createContext({window: {}});
  vm.runInContext(fs.readFileSync(path.join(projectRoot, 'shared/email-editor.js'), 'utf8'), context);
  vm.runInContext(fs.readFileSync(path.join(projectRoot, 'letters', letterId, 'letter-module.js'), 'utf8'), context);
  return context.window.letterModules[letterId].composeQuestions(markup, fs.readFileSync(path.join(projectRoot, 'shared/email-editor.html'), 'utf8'));
}

function sha256(text) {
  // Git uses CRLF on Windows and LF in CI; preserve every other output byte.
  return crypto.createHash('sha256').update(text.replace(/\r\n/g, '\n')).digest('hex');
}

function attributes(text) {
  const entries = Array.from(text.matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g),
    (match) => [match[1], match[2] ?? match[3] ?? match[4] ?? true]);
  return Object.fromEntries(entries.sort(([left], [right]) => left.localeCompare(right)));
}

function controls(markup) {
  const result = [];
  const tags = /<(input|select|textarea|button)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/g;
  for (const match of markup.matchAll(tags)) {
    const [, tag, attributeText] = match;
    const control = { tag, attributes: attributes(attributeText) };
    if (tag !== 'input') {
      const contentStart = match.index + match[0].length;
      const contentEnd = markup.indexOf(`</${tag}>`, contentStart);
      assert(contentEnd >= 0, `Missing closing tag for ${tag}`);
      const content = markup.slice(contentStart, contentEnd).replace(/\r\n/g, '\n');
      if (tag === 'select') {
        control.options = Array.from(content.matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option>/g),
          (option) => ({ attributes: attributes(option[1]), text: option[2] }));
      } else {
        control.text = content;
      }
    }
    result.push(control);
  }
  return result;
}

function getFormSignature(html, letterId, previewSampleIds) {
  const questions = [];
  const blocks = /<(label|div|fieldset)\b([^>]*\bdata-letter-question="([^"]+)"[^>]*)>([\s\S]*?)<\/\1>/g;
  for (const match of html.matchAll(blocks)) {
    if (match[3] !== letterId) continue;
    questions.push({
      tag: match[1],
      attributes: attributes(match[2]),
      controls: controls(match[4]),
      // Ignore indentation only; wording, content, structure and field order stay exact.
      markupHash: sha256(match[0].replace(/\r\n/g, '\n').split('\n').map((line) => line.trim()).join('\n'))
    });
  }
  const questionCount = Array.from(html.matchAll(/data-letter-question="([^"]+)"/g))
    .filter((match) => match[1] === letterId).length;
  assert.equal(questions.length, questionCount, `Unrecognized question block for ${letterId}`);
  const previewButtons = controls(html).filter((control) => control.tag === 'button'
    && previewSampleIds.includes(control.attributes['data-preview-sample']));
  return { questions, previewButtons };
}

// Model the form APIs used by the state reader from the shipped question markup.
// This intentionally leaves browser rendering/event behavior to browser checks.
function createFormHarness() {
  const fixture = JSON.parse(fs.readFileSync(formFixturePath, 'utf8'));
  const groups = [];
  const fields = [];
  const reads = [];
  const emptyElement = { value: '', querySelectorAll() { return []; } };
  const letterType = { value: '' };

  function addField(control, group, dynamic = false) {
    const attrs = control.attributes;
    const selected = control.options?.find((option) => option.attributes.selected)
      || control.options?.[0];
    let value = String(selected?.attributes.value ?? attrs.value ?? control.text ?? '');
    const field = {
      name: attrs.name || '',
      tagName: control.tag.toUpperCase(),
      type: attrs.type || '',
      dataset: {},
      required: Boolean(attrs.required),
      checked: Boolean(attrs.checked),
      dynamic,
      group,
      get value() { reads.push({ letterId: group.dataset.letterQuestion, name: this.name }); return value; },
      set value(next) { value = String(next); },
      closest() { return group; }
    };
    fields.push(field);
    return field;
  }

  for (const letterId of Object.keys(fixture.letters)) {
    const markup = readQuestions(letterId);
    for (const question of getFormSignature(markup, letterId, []).questions) {
      const dataset = Object.fromEntries(Object.entries(question.attributes)
        .filter(([name]) => name.startsWith('data-'))
        .map(([name, value]) => [name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase()), value]));
      const group = { dataset, hidden: true, style: { display: 'none' }, attributes: question.attributes };
      groups.push(group);
      question.controls.filter((control) => control.tag !== 'button').forEach((control) => addField(control, group));
    }
  }

  function queryFields(selector) {
    const name = selector.match(/\[name="([^"]+)"\]/)?.[1];
    return fields.filter((field) => (!name || field.name === name)
      && (!selector.startsWith('input[') || field.tagName === 'INPUT')
      && (!selector.endsWith(':checked') || field.checked));
  }

  const form = { elements: { letterType }, querySelectorAll: queryFields };
  const questionMount = { querySelectorAll: queryFields };
  return {
    fields,
    reads,
    document: {
      querySelector(selector) {
        if (selector === '#builder-form') return form;
        if (selector === '#letter-specific-questions') return questionMount;
        return emptyElement;
      },
      querySelectorAll(selector) {
        if (selector === '[data-letter-question]') return groups;
        if (selector === '[data-dependent-question]') return groups.filter((group) => group.dataset.dependentQuestion);
        if (selector === '.additional-pod-fields') return groups.filter((group) => String(group.attributes.class).includes('additional-pod-fields'));
        return [];
      }
    },
    fill(state) {
      letterType.value = state.letterType;
      for (let index = fields.length - 1; index >= 0; index -= 1) {
        if (fields[index].dynamic) fields.splice(index, 1);
      }
      for (const group of groups) {
        const active = group.dataset.letterQuestion === state.letterType;
        group.hidden = !active;
        group.style.display = active ? '' : 'none';
      }
      for (const field of fields) {
        if (field.type === 'checkbox') {
          field.checked = field.group.dataset.letterQuestion === state.letterType
            ? (state.metadataOptions || []).includes(field.value) : true;
        } else {
          field.value = field.group.dataset.letterQuestion === state.letterType
            ? state[field.name] ?? '' : `Unrelated ${field.group.dataset.letterQuestion}`;
        }
      }
      const podGroup = groups.find((group) => group.dataset.letterQuestion === state.letterType
        && String(group.attributes.class).includes('additional-pod-fields'));
      if (podGroup) {
        for (const value of state.additionalPreventSpecificPodNames || []) {
          addField({ tag: 'input', attributes: { type: 'text', name: 'additionalPreventSpecificPodName', value } }, podGroup, true);
        }
      }
      reads.length = 0;
    }
  };
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

async function validateFormState(fixture) {
  const forms = JSON.parse(fs.readFileSync(formFixturePath, 'utf8')).letters;
  const harness = createFormHarness();
  const generator = loadGenerator(projectRoot, harness);
  const failures = [];

  for (const testCase of fixture.cases) {
    harness.fill(testCase.state);
    const state = plain(generator.readFormState());
    const ownedFields = new Set(forms[state.letterType].questions.flatMap((question) => question.controls)
      .map((control) => control.attributes.name)
      .filter((name) => name && Object.hasOwn(testCase.state, name)));
    const expected = Object.fromEntries([...ownedFields].map((name) => [name, testCase.state[name]]));
    if (ownedFields.has('logoUrl')) expected.logoUrl = expected.logoUrl.trim();
    if (ownedFields.has('preventSpecificPodName')) expected.preventSpecificPodName = expected.preventSpecificPodName.trim();
    Object.assign(expected, {
      libraryName: '', letterType: state.letterType,
      metadataOptions: testCase.state.metadataOptions,
      additionalPreventSpecificPodNames: ownedFields.has('preventSpecificPodName')
        ? testCase.state.additionalPreventSpecificPodNames.map((value) => value.trim()).filter(Boolean) : []
    });
    assert.deepEqual(state, expected, `${testCase.name}: answers must come only from this letter's actual form controls`);
    assert(harness.reads.every((read) => read.letterId === state.letterType), `${testCase.name}: read another letter's form values`);
    const actual = await measureCase(generator, { state });
    for (const kind of ['xsl', 'previewXsl']) {
      if (actual[kind] !== expectedOutput(generator, testCase)[kind]) failures.push(`${testCase.name}: form-driven ${kind} changed`);
    }
  }
  assert.equal(failures.length, 0, `Form-driven output must match the approved baseline:\n${failures.join('\n')}`);

  // Give every inactive module conflicting config, including sample IDs that
  // overlap the selected letter. None may alter that letter's collected state.
  for (const letterId of Object.keys(forms)) {
    const testCase = fixture.cases.find((entry) => entry.name === `${letterId}/customized-all-metadata`)
      || fixture.cases.find((entry) => entry.name === `${letterId}/minimal`);
    const selectedModule = generator.window.letterModules[letterId];
    harness.fill({ ...testCase.state, logoUrl: '  https://example.org/logo.png  ', customMessageText: '  Preserve message spacing.\n  ' });
    const state = plain(generator.readFormState());
    if (selectedModule.stateFields.includes('logoUrl')) {
      assert.equal(state.logoUrl, 'https://example.org/logo.png', `${letterId}: own URL trimming was lost`);
    }
    if (Object.hasOwn(state, 'customMessageText')) {
      assert.equal(state.customMessageText, '  Preserve message spacing.\n  ', `${letterId}: message whitespace changed`);
    }
    const before = await measureCase(generator, { state });
    const allowedSamples = plain(generator.getAllowedPreviewSamples(letterId));
    const sampleId = allowedSamples[0];
    const sampleText = fs.readFileSync(path.join(projectRoot, selectedModule.previewSamples[sampleId].file), 'utf8');
    // Configure before app startup too, so a cached union of module settings
    // cannot conceal cross-letter coupling.
    const isolatedGenerator = loadGenerator(projectRoot, harness, (modules) => {
      for (const otherId of Object.keys(forms).filter((id) => id !== letterId)) {
        modules[otherId] = {
          ...modules[otherId],
          stateFields: ['unrelatedField'],
          trimFields: ['customMessageText', 'unrelatedField'],
          previewSamples: { [sampleId]: { label: 'Another letter', file: './missing-other-letter.xml' } },
          normalizeState(value) { return { ...value, unrelatedField: 'Other module default' }; },
          getAllowedPreviewSamples() { throw new Error('Used an inactive letter preview configuration'); }
        };
      }
    });
    for (const otherId of Object.keys(forms).filter((id) => id !== letterId)) {
      isolatedGenerator.window.letterModules[otherId].normalizeState = () => { throw new Error('Used an inactive letter normalizer'); };
    }
    harness.reads.length = 0;
    assert.deepEqual(plain(isolatedGenerator.readFormState()), state, `${letterId}: another module changed active state`);
    assert(harness.reads.every((read) => read.letterId === letterId), `${letterId}: inactive module config caused an unrelated form read`);
    assert.deepEqual(plain(isolatedGenerator.getAllowedPreviewSamples(letterId)), allowedSamples, `${letterId}: another module changed preview choices`);
    assert.equal(await isolatedGenerator.getSampleXml(sampleId), sampleText, `${letterId}: another module changed sample selection`);
    assert.deepEqual(await measureCase(isolatedGenerator, { state: isolatedGenerator.readFormState() }), before, `${letterId}: another module changed generation`);
  }

  harness.fill({ letterType: '', metadataOptions: [] });
  assert.deepEqual(plain(generator.readFormState()), {
    libraryName: '', letterType: '', metadataOptions: [], additionalPreventSpecificPodNames: []
  }, 'No selected letter must not inherit the first letter\'s fields or defaults');
  assert.equal(harness.reads.length, 0, 'No selected letter must not read any letter\'s answers');
}

function validateForms() {
  const fixture = JSON.parse(fs.readFileSync(formFixturePath, 'utf8'));
  for (const [letterId, expected] of Object.entries(fixture.letters)) {
    const markup = readQuestions(letterId);
    const questionTemplate = markup.match(/<template data-letter-questions>([\s\S]*?)<\/template>/);
    const previewTemplate = markup.match(/<template data-letter-preview-samples>([\s\S]*?)<\/template>/);
    assert(questionTemplate, `${letterId} needs its own question template`);
    assert(previewTemplate, `${letterId} needs its own preview button template`);
    const scopedMarkup = questionTemplate[1] + previewTemplate[1];
    for (const match of scopedMarkup.matchAll(/data-letter-question="([^"]+)"/g)) {
      assert.equal(match[1], letterId, `${letterId} contains another letter's question`);
    }
    const previewSampleIds = expected.previewButtons.map((button) => button.attributes['data-preview-sample']);
    const actual = getFormSignature(scopedMarkup, letterId, previewSampleIds);
    assert.equal(actual.questions.length, expected.questions.length, `${letterId} question count changed from the saved baseline`);
    actual.questions.forEach((question, index) => {
      assert.deepEqual(question, expected.questions[index], `${letterId} question ${index + 1} changed from the saved baseline`);
    });
    const expectedControls = expected.questions.flatMap((question) => question.controls);
    assert.deepEqual(controls(questionTemplate[1]), expectedControls,
      `${letterId} has unexpected or reordered form controls`);
    assert.deepEqual(actual.previewButtons, expected.previewButtons, `${letterId} preview controls changed from the saved baseline`);
    const actualPreviewButtons = controls(previewTemplate[1]).filter((control) => control.tag === 'button');
    assert.equal(actualPreviewButtons.length, expected.previewButtons.length, `${letterId} has unexpected preview buttons`);
  }
}

async function measureCase(generator, testCase) {
  const xsl = await generator.getTemplateText(testCase.state);
  const previewXsl = generator.buildPreviewSafeXsl(xsl, testCase.state);
  return { xsl: sha256(xsl), previewXsl: sha256(previewXsl) };
}

function expectedOutput(generator, testCase) {
  const module = generator.window.letterModules[testCase.state.letterType];
  const template = module.getTemplateFile?.(testCase.state) || module.definition.templateFile;
  // Preserve the approved result for either source line ending.
  const usesCrLf = fs.readFileSync(path.join(projectRoot, template), 'utf8').includes('\r\n');
  return !usesCrLf && testCase.expectedLf ? testCase.expectedLf : testCase.expected;
}

async function validateEmailBodyEditor(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  assert(!/name="(?:loginMethod|downloadLinkText|departmentEmail)"/.test(readQuestions(letterType)), 'Obsolete setup questions are absent');
  const documentQuestions=readQuestions(letterType);
  assert(documentQuestions.includes('data-email-editor-step') && module.handleFormSubmit, 'Document Delivery uses the shared editor');
  assert(!documentQuestions.includes('data-email-source-question') && !documentQuestions.includes('Do you want to use existing XSL and XML?'), 'Document Delivery has no second setup question');
  assert(documentQuestions.includes('data-email-toolbar-upload="xsl"') && documentQuestions.includes('data-email-toolbar-upload="xml"'), 'The message action row offers XSL and XML uploads');
  assert.deepEqual(plain(module.stateFields), ['emailBody','deliverySignIn'], 'Document Delivery collects the message and a sign-in choice');
  for (const deliverySignIn of ['', 'other', undefined]) {
    assert.deepEqual(plain(module.validateState({deliverySignIn, emailBody:'[{"text":"Hello"}]'})).fields, ['deliverySignIn']);
  }
  const validState = { letterType, deliverySignIn: 'saml', departmentEmail: 'ill+books@example.edu', emailBody: JSON.stringify([{tag:'p',children:[{text:'Hello '},{token:'patron-first-name'},{text:' '},{token:'patron-last-name'}]}]) };
  assert.equal(module.validateState(validState), null, 'An edited message must be ready to customize');
  const defaultXsl = await generator.getTemplateText(validState);
  assert(!/<xsl:call-template\b[^>]*name="senderReceiver"/.test(defaultXsl),
    'The generated email must not add a built-in recipient line above its greeting');
  assert(!generator.buildPreviewSafeXsl(defaultXsl, validState).includes('To:'),
    'The email preview must not add a second patron-name line');
  assert(defaultXsl.includes('<p>Hello ')
    && defaultXsl.includes('notification_data/user_for_printing/first_name')
    && defaultXsl.includes('notification_data/user_for_printing/last_name'),
    'An explicitly edited greeting must retain its patron name fields');
  for (const value of ['', 'not JSON', '{}', '[]', '[null]', '[{"text":"   "}]', '[{"tag":"p","children":[{"tag":"br"}]}]']) {
    assert.deepEqual(plain(module.validateState({ ...validState, emailBody: value })).fields, ['emailBody'],
      'An empty or unreadable message must ask the user to enter email text');
  }

  const body = JSON.stringify([
    { tag: 'p', children: [{ tag: 'strong', children: [{ text: 'Ready & available <today>' }] }, { text: ' ' }, { token: 'item-title' }] },
    { tag: 'ul', children: [{ tag: 'li', children: [{ tag: 'em', children: [{ text: 'Download your item: ' }] }, { token: 'download-link' }] }] },
    { tag: 'p', children: [{ tag: 'u', children: [{ text: 'Contact us: ' }] }, { token: 'department-email' }] }
  ]);
  for (const deliverySignIn of ['local', 'saml', 'cas']) {
    const xsl = await generator.getTemplateText({ ...validState, deliverySignIn, emailBody: body });
    assert(/<strong>Ready &amp; available &lt;today&gt;<\/strong>/.test(xsl),
      'Rich formatting and XML-sensitive text must survive email export');
    assert(/<ul>\s*<li>\s*<em>/.test(xsl) && /<\/li>\s*<\/ul>/.test(xsl) && xsl.includes('<u>'),
      'Lists, emphasis, and underlining must remain in the generated email');
    assert(xsl.includes('<xsl:value-of select="notification_data/phys_item_display/title"/>'),
      'The title chip must use the current item title from XML');
    assert(xsl.includes(`<xsl:value-of select="notification_data/download_url_${deliverySignIn}"/>`),
      'The download chip must use the chosen login URL');
    for (const otherMethod of ['local', 'saml', 'cas'].filter(value => value !== deliverySignIn)) {
      assert(!xsl.includes(`notification_data/download_url_${otherMethod}`), 'The custom message must not include other login URLs');
    }
    assert(/<a href="mailto:ill\+books@example.edu">ill\+books@example.edu<\/a>/.test(xsl),
      'The department email chip must use the department answer as a clickable address');
    assert(!xsl.includes('@@your_request@@') && /<xsl:call-template name="lastFooter"\s*\/>/.test(xsl),
      'Editing the message must replace the default body while preserving the library footer');
  }

  const compiled = module.renderEmailBody(JSON.stringify([
    { tag: 'a', href: 'https://example.edu/{guide}?a=1&b=2', onclick: 'alert(1)', children: [{ text: 'Guide & help' }] },
    { tag: 'a', href: 'javascript:alert(1)', children: [{ text: 'Unsafe link text' }] },
    { tag: 'script', children: [{ text: '<script>alert(1)</script>' }] },
    { tag: 'img', src: 'https://example.edu/tracker', onerror: 'alert(1)' },
    { tag: 'xsl:value-of', select: 'secret', children: [] },
    { token: 'department-email' }
  ]), { ...validState, departmentEmail: 'ill&help@example.edu' });
  assert(compiled.includes('href="https://example.edu/{{guide}}?a=1&amp;b=2"'),
    'User links must escape XML and XSL attribute expressions');
  assert(compiled.includes('Guide &amp; help') && compiled.includes('Unsafe link text'),
    'Link labels must remain readable even when an unsafe address is removed');
  assert(compiled.includes('mailto:ill&amp;help@example.edu') && compiled.includes('ill&amp;help@example.edu'),
    'Department addresses must be escaped in both links and visible text');
  assert(!/<script|<img|javascript:|onclick=|onerror=|select="secret"/.test(compiled),
    'Pasted attributes, unsafe links, and arbitrary HTML or XSL must not enter exported email markup');
  assert.equal(module.renderEmailBody('malformed JSON', validState), '', 'Unreadable editor state must not become raw markup');
}

function validateSimplifiedEmails(generator) {
  for (const letterId of ['analytics-letter', 'api-based-letter', 'automatic-loans-renew-notice', 'document-delivery-notification-letter']) {
    const isDelivery = letterId === 'document-delivery-notification-letter';
    const module = generator.window.letterModules[letterId];
    const markup = readQuestions(letterId);
    const buttons = controls(markup).filter(control => control.tag === 'button');
    const expectedTokens = [
      'alma-logo', 'hosted-image', ...(isDelivery ? ['download-link'] : []), 'department-email', 'custom-link',
      'barcode-item', 'barcode-external', 'barcode-internal',
      'date-today-usa', 'date-today-europe', 'date-today-readable-usa', 'date-today-readable-europe'
    ];
    assert.deepEqual(buttons.map(button => button.attributes['data-email-insert']).filter(Boolean), expectedTokens,
      letterId + ' offers the correct simplified insert options');
    assert.deepEqual(buttons.map(button => button.attributes['data-email-add-condition']).filter(Boolean), ['if'],
      letterId + ' offers only the visual IF builder');
    if (!isDelivery) {
      assert(!/deliverySignIn|download-link|sign-in method/i.test(markup), letterId + ' has no Document Delivery instructions');
      assert.equal(module.validateState({emailBody:'[{"text":"Hello"}]'}), null, letterId + ' accepts a message without sign-in');
      assert.deepEqual(plain(module.validateState({emailBody:'[]'})).fields, ['emailBody'], letterId + ' still requires a message');
    }
  }
}

function validateEmailMetadata(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  const markup = readQuestions(letterType);
  // Older saved messages can still contain named method tokens.
  for (const method of ['local','saml','cas']) {
    for (const loginMethod of ['local','saml','cas']) {
      const output=module.renderEmailBody(JSON.stringify([{token:'download-link-'+method}]),{loginMethod,downloadLinkText:'View Digital Item'});
      assert(output.includes('notification_data/download_url_'+method), 'Explicit link inserts always use their named authentication method');
      assert(!output.includes('download_url_'+({local:'saml',saml:'cas',cas:'local'}[method])), 'Explicit links must not switch destinations with the setup answer');
    }
  }

  const variableList = controls(markup).find(control => Object.hasOwn(control.attributes, 'data-email-metadata-field'));
  assert(markup.includes('data-email-variable-results role="listbox"'), 'Matching variables use a styled, keyboard-accessible list');
  assert(markup.includes('class="email-variable-name"') && markup.includes('class="email-variable-example"') && markup.includes('class="email-variable-path"'), 'Each result includes a name bubble, XML example, and path');
  assert(!markup.includes('email-recommended-metadata'), 'The variable picker must not include recommended buttons');
  assert(variableList.options.find(option => option.attributes.value === 'item-title').text.startsWith('Title -'), 'The variable list shows field names and XML paths');
  for (const selected of ['local','saml','cas']) {
    for (const method of ['local','saml','cas']) {
      const fragment = `<xsl:if xmlns:xsl="http://www.w3.org/1999/XSL/Transform" test="notification_data/download_url_${method} != ''"><p>${method}</p></xsl:if>`;
      assert(module.isSourceVisible(fragment, {loginMethod:selected}), 'All login sections remain available for direct editing');
    }
    assert(module.isSourceVisible('<xsl:if test="notification_data/terms_of_use != \'\'">Terms</xsl:if>', {loginMethod:selected}), 'Unrelated conditions must remain visible');
  }
  for (const [key, caption] of [['terms_of_use','Terms of Use'], ['borrowing_terms','Borrowing Terms'], ['max_num_of_views','Maximum Views'], ['for_saml_users','SAML Download Link']]) {
    assert.equal(module.sourceCaption({textContent: '@@' + key + '@@', localName:'if'}), 'Condition: ' + caption, 'Protected source sections must have meaningful Condition captions');
  }
  const preferredFields = {
    'item-title': 'title',
    author: 'author', 'journal-title': 'journal_title', year: 'year', volume: 'volume', issue: 'issue', pages: 'pages',
    'chapter-title': 'chapter_title', 'chapter-author': 'chapter_author', publisher: 'publisher',
    'publication-place': 'place_of_publication', edition: 'edition', isbn: 'isbn', issn: 'issn', doi: 'doi',
    'oclc-number': 'oclc_number', 'material-type': 'material_type'
  };
  assert.deepEqual(Object.keys(module.metadataTokens), Object.keys(preferredFields),
    'The email editor must expose the supported bibliographic metadata set');
  for (const [token, field] of Object.entries(preferredFields)) {
    const compiled = module.renderEmailBody(JSON.stringify([{ token }]), {});
    const path = `notification_data/${token === 'item-title' ? 'phys_item_display' : 'resource_sharing_request/flat_d'}/${field}`;
    assert.equal(compiled, `<xsl:value-of select="${path}"/>`,
      `${token}: insert the XML field directly without guards, fallback branches, or helper variables`);
    assert.equal((compiled.match(new RegExp(`<xsl:text>${module.metadataTokens[token].label}: </xsl:text>`, 'g')) || []).length, 0,
      `${token}: the generated email must not add a built-in label to the variable`);
    assert(variableList.options.find(option => option.attributes.value === token).text.startsWith(module.metadataTokens[token].label + ' -'), `${token}: the XML variable is available in the searchable list`);
    assert.equal(module.validateState({ loginMethod: 'saml', departmentEmail: 'ill@example.edu', emailBody: JSON.stringify([{ token }]) }), null,
      `${token}: metadata chips must count as editable email content`);
  }
  const separate = module.renderEmailBody(JSON.stringify([{label:'title'},{text:': '},{token:'item-title'}]), {});
  assert(separate.includes('@@title@@') && !separate.includes('<xsl:text>Title: </xsl:text>'), 'A separately added Alma label must retain its own marker without duplicating a built-in metadata caption');
  const year = module.renderEmailBody(JSON.stringify([{ token: 'year' }]), {});
  assert.equal(year, '<xsl:value-of select="notification_data/resource_sharing_request/flat_d/year"/>',
    'Year outputs its XML field without conditional fallback logic');
  assert.equal(module.renderEmailBody(JSON.stringify([{ token: 'unknown-metadata' }]), {}), '',
    'Unknown metadata must not leak raw token names into the email');

  const render = nodes => module.renderEmailBody(JSON.stringify(nodes), {});
  const tokenNode = token => ({ token });
  const paragraph = children => ({ tag: 'p', children });
  const emptyParagraph = render([paragraph([{ tag: 'strong', children: [tokenNode('isbn')] }, { text: '\u00a0' }])]);
  assert.equal(emptyParagraph, '<p><strong><xsl:value-of select="notification_data/resource_sharing_request/flat_d/isbn"/></strong><xsl:text>\u00a0</xsl:text></p>',
    'Blank variables preserve their paragraph, formatting, and user-entered spacing');
  const emptyList = render([{ tag: 'ul', children: [{ tag: 'li', children: [tokenNode('isbn')] }] }]);
  assert(emptyList.startsWith('<ul><li>') && !emptyList.includes('<xsl:if'),
    'Lists remain ordinary markup unless the user adds a condition');
  const inline = render([tokenNode('author'), { text: ' ' }, tokenNode('isbn'), { text: ' ' }, tokenNode('doi')]);
  assert.equal((inline.match(/<xsl:text> <\/xsl:text>/g)||[]).length, 2,
    'Spaces between variables remain literal text');
  assert(!inline.includes('<xsl:if') && !inline.includes('<xsl:choose') && !inline.includes('<xsl:variable'),
    'Inserting variables never creates automatic conditional logic');
  const lineBreaks = render([tokenNode('isbn'), { tag: 'br' }, tokenNode('doi')]);
  assert(lineBreaks.includes('<br />') && !lineBreaks.includes('<xsl:if'),
    'Line breaks remain ordinary markup');
  const conditional=render([{condition:{field:'isbn',operator:'notEmpty',value:''},children:[paragraph([tokenNode('isbn')])]}]);
  assert.equal((conditional.match(/<xsl:if /g)||[]).length,1,'Only an explicitly inserted condition adds an IF');
  const prose = render([paragraph([{ text: 'Keep this prose.' }, tokenNode('isbn')])]);
  assert(prose.includes('<p>Keep this prose.'),
    'Ordinary email prose must stay visible when nearby metadata is empty');
  const defaultBody = render(JSON.parse(module.defaultEmailBody));
  assert.equal((defaultBody.match(/<xsl:text>Title: <\/xsl:text>/g) || []).length, 0,
    'The initial email must use value-only Title metadata');
}

function validateEmailMisc(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  const markup = readQuestions(letterType);
  const images = controls(markup).filter(button => ['alma-logo','hosted-image'].includes(button.attributes['data-email-insert']));
  assert.deepEqual(images.map(button => button.text), ['Logo', 'Image'], 'The simplified editor keeps the logo and image inserts');
  const fields = {
    'patron-first-name': { label: 'Patron First Name', field: 'first_name' },
    'patron-last-name': { label: 'Patron Last Name', field: 'last_name' }
  };
  assert.deepEqual(Object.keys(module.miscTokens), Object.keys(fields),
    'The starter supports both patron name parts');
  for (const [token, { label, field }] of Object.entries(fields)) {
    assert.equal(module.miscTokens[token].label, label);
    const compiled = module.renderEmailBody(JSON.stringify([{ token }]), {});
    const primary = `notification_data/user_for_printing/${field}`;
    assert.equal(compiled, `<xsl:value-of select="${primary}"/>`,
      `${token}: output the separate name field with one direct value-of instruction`);
    const paragraph = module.renderEmailBody(JSON.stringify([{ tag: 'p', children: [{ token }, { text: '\u00a0' }] }]), {});
    assert.equal(paragraph, `<p><xsl:value-of select="${primary}"/><xsl:text>\u00a0</xsl:text></p>`,
      `${token}: names do not add automatic conditions or remove their surrounding spacing`);
    assert.equal(module.validateState({ loginMethod: 'saml', departmentEmail: 'ill@example.edu', emailBody: JSON.stringify([{ token }]) }), null,
      `${token}: a patron-name insert must count as email content`);
  }
}

async function validateDownloadLinkText(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  const markup = readQuestions(letterType);
  assert(!/name="(?:loginMethod|downloadLinkText|departmentEmail)"/.test(markup), 'Removed questions must not remain hidden form requirements');
  for (const method of ['local','saml','cas']) {
    const state={letterType,deliverySignIn:method,emailBody:JSON.stringify([{token:'download-link',linkText:'Read your document'}])};
    assert.equal(module.validateState(state),null,'One sign-in choice and a message enable preview');
    const code=await generator.getTemplateText(state);
    assert(code.includes('Read your document') && code.includes('notification_data/download_url_'+method),'Link captions and destinations are controlled directly in the editor');
  }
  for (const [token,label,src,alt] of [
    ['barcode-item','Item Barcode','cid:item_id_barcode.png','Item Barcode'],
    ['barcode-external','External ID','cid:group_qualifier.png','group_qualifier'],
    ['barcode-internal','Internal ID','cid:resource_sharing_request_id.png','Internal ID']
  ]) {
    const button=controls(markup).find(control=>control.attributes['data-email-insert']===token);
    assert.equal(button.text,label,'Barcode inserts use the requested names');
    const image='<img src="'+src+'" alt="'+alt+'" />';
    assert.equal(module.renderEmailBody(JSON.stringify([{token}]),{}),image,'Barcode inserts keep the supplied Alma CID reference');
    assert.equal(module.renderEmailBody(JSON.stringify([{tag:'p',children:[{token}]}]),{}),'<p>'+image+'</p>','Barcodes can be inserted into ordinary paragraphs without orphan table rows');
  }
  assert.equal(module.renderEmailBody(JSON.stringify([{token:'alma-logo'}]),{}),'<img src="cid:logo.jpg" alt="logo"/>','Logo uses the same Alma-configured CID image as the other letters');
  for (const token of ['shipping-label','return-label']) {
    const code=module.renderEmailBody(JSON.stringify([{tag:'p',children:[{token}]}]),{});
    assert(code.startsWith('<div><table class="shippingLabel"') && code.endsWith('</table></div>'),'Address labels export valid block layout instead of a table inside a paragraph');
    assert(code.includes('Return To') && code.includes('Ship To') && code.includes('notification_data/organization_unit/address/line1') && code.includes('notification_data/partner_address/line1'),'Both labels support library and partner XML addresses');
    const firstLibrary=code.indexOf('notification_data/items/physical_item_display_for_printing/owning_library_details/name');
    const firstPartner=code.indexOf('notification_data/partner_name');
    assert(token==='shipping-label' ? firstLibrary<firstPartner : firstPartner<firstLibrary,'Return Label reverses the Shipping Label addresses');
    assert(!code.includes('call-template'),'Labels do not depend on helper templates from other letters');
  }
  for (const [token, caption] of [
    ['date-today-usa', "Today's Date (USA numeric)"],
    ['date-today-europe', "Today's Date (European numeric)"],
    ['date-today-readable-usa', "Today's Date (USA readable)"],
    ['date-today-readable-europe', "Today's Date (European readable)"]
  ]) {
    const button=controls(markup).find(control=>control.attributes['data-email-insert']===token);
    assert.equal(button.text.replace(/&apos;/g,"'"),caption,'Static date captions identify the format before live examples are initialized');
    const code=module.renderEmailBody(JSON.stringify([{token}]),{});
    assert(code.includes('notification_data/general_data/current_date'),'Date inserts read the current date from Alma XML');
    assert(!/2026|call-template|new Date/.test(code),'Dates remain dynamic and require no missing helper template');
  }
  const image = src => module.renderEmailBody(JSON.stringify([{token:'hosted-image',src}]),{});
  assert.equal(image('https://library.example.edu/image.png?a=1&b=2'),'<img src="https://library.example.edu/image.png?a=1&amp;b=2" alt="" style="max-width:100%;height:auto;"/>','Hosted images use the entered URL and escape query parameters');
  for (const src of ['', 'javascript:alert(1)', 'data:image/svg+xml,unsafe', 'mailto:help@example.edu', 'https://example.edu/" onerror="bad']) {
    assert.equal(image(src),'(Add Image URL Here)','Only valid hosted HTTP or HTTPS image URLs can compile');
  }
  const link = node => module.renderEmailBody(JSON.stringify([{token:'custom-link', ...node}]), {});
  assert.equal(link({href:'https://library.example.edu/help?a=1&b=2',linkText:'Help & support <here>'}), '<a href="https://library.example.edu/help?a=1&amp;b=2">Help &amp; support &lt;here&gt;</a>', 'Basic links compile directly with escaped URL and display text');
  assert.equal(link({href:'https://library.example.edu',linkText:''}), '<a href="https://library.example.edu">https://library.example.edu</a>', 'A link with no display text uses its URL');
  for (const href of ['javascript:alert(1)', 'data:text/html,unsafe', 'https://example.edu/" onclick="bad']) {
    assert.equal(link({href,linkText:'Read more'}), 'Read more', 'Unsafe URLs cannot become clickable links');
  }
  assert.equal(link({href:'',linkText:''}), '(Add Link Here)', 'An unfinished link has a plain placeholder');
  const email=module.renderEmailBody(JSON.stringify([{token:'department-email'}]),{});
  assert.equal(email,'(Add Email Here)','An empty Email bubble outputs a placeholder instead of reading XML');
  assert.equal(module.renderEmailBody(JSON.stringify([{token:'department-email',emailAddress:'help+ill@example.edu'}]),{}),'<a href="mailto:help+ill@example.edu">help+ill@example.edu</a>','The entered address supplies both the email text and destination');
}

async function validateEmailFormatting(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  const render = nodes => module.renderEmailBody(JSON.stringify(nodes), { loginMethod: 'saml', departmentEmail: 'ill@example.edu' });
  function declarations(markup, tag) {
    const style = markup.match(new RegExp(`<${tag}\\b[^>]*\\bstyle="([^"]*)"`))?.[1] || '';
    return Object.fromEntries(style.split(';').filter(value => value.trim()).map(value => {
      const colon = value.indexOf(':');
      return [value.slice(0, colon).trim(), value.slice(colon + 1).trim()];
    }));
  }
  const body = [
    { tag: 'p', style: { textAlign: 'center' }, children: [
      { tag: 'span', style: { color: 'rgb(18, 52, 86)', backgroundColor: '#fff176', fontSize: '24px' }, children: [{ text: 'Ready & available' }] }
    ] },
    { tag: 'p', style: { textAlign: 'right' }, children: [
      { tag: 's', children: [{ text: 'Old wording' }] },
      { tag: 'sup', children: [{ text: '2' }] },
      { tag: 'sub', children: [{ text: 'n' }] }
    ] }
  ];
  const compiled = render(body);
  assert.equal(declarations(compiled, 'p')['text-align'], 'center', 'Paragraph alignment must survive email export');
  assert.deepEqual(declarations(compiled, 'span'), {
    color: '#123456', 'background-color': '#fff176', 'font-size': '24px'
  }, 'Text color, highlight, and font size must survive export as safe inline CSS');
  assert(compiled.includes('<s>Old wording</s>')
    && compiled.includes('<sup>2</sup>') && compiled.includes('<sub>n</sub>'),
  'Standard inline formatting must retain its semantic elements');
  for (const textAlign of ['left', 'center', 'right', 'justify']) {
    assert.equal(declarations(render([{ tag: 'p', style: { textAlign }, children: [{ text: 'Aligned text' }] }]), 'p')['text-align'], textAlign,
      `${textAlign}: the chosen paragraph alignment must be exported`);
  }
  for (const fontSize of ['10px', '13px', '16px', '18px', '24px', '32px', '48px']) {
    assert.equal(declarations(render([{ tag: 'span', style: { fontSize }, children: [{ text: 'Sized text' }] }]), 'span')['font-size'], fontSize,
      `${fontSize}: supported font sizes must be retained`);
  }
  const transparent = render([{ tag: 'span', style: { backgroundColor: 'transparent' }, children: [{ text: 'No highlight' }] }]);
  for (const border of ['none', '1px solid #687582', 'url(https://example.edu/tracker)']) {
    const table = render([{ tag: 'table', style: {border}, children: [{tag: 'tbody', children: [{tag: 'tr', children: [
      {tag: 'td', style: {border}, children: [{text: 'First cell'}]},
      {tag: 'td', style: {border}, children: [{tag: 'br'}]}
    ]}]}]}]);
    assert(table.includes('<table ') && table.includes('<tbody><tr>') && (table.match(/<td /g) || []).length === 2,
      'Email tables must preserve their rows, populated cells, and empty cells');
    assert.equal(declarations(table, 'td').border, border === 'none' ? 'none' : '1px solid #687582',
      'Table borders must retain the chosen visibility while rejecting arbitrary CSS');
    assert(!table.includes('tracker') && !table.includes('show-table-guides'), 'Editing guides and unsafe table styling must not enter the email');
  }
  assert.equal(declarations(transparent, 'span')['background-color'], 'transparent', 'Clearing a highlight must be represented without a retained highlight color');
  const unsafe = render([{ tag: 'span', style: {
    textAlign: 'right', color: 'expression(alert(1))', backgroundColor: 'url(https://example.edu/tracker)',
    fontSize: '999px', position: 'fixed', backgroundImage: 'url(https://example.edu/tracker)',
    cssText: 'color:red;position:fixed', onclick: 'alert(1)'
  }, children: [{ text: 'Preserve safe text' }] }]);
  assert.deepEqual(declarations(unsafe, 'span'), {}, 'Inline nodes must reject block-only alignment and unsafe or unsupported CSS');
  assert(!/expression\(|tracker|position|onclick|style=/.test(unsafe) && unsafe.includes('Preserve safe text'),
    'Rejected styling must not remove safe text or leak arbitrary CSS into email output');
  const unsafeAlignment = render([{ tag: 'p', style: { textAlign: 'center;color:red' }, children: [{ text: 'Safe content' }] }]);
  assert.deepEqual(declarations(unsafeAlignment, 'p'), {}, 'Alignment values must not inject additional CSS declarations');
  const token = render([{ token: 'item-title', style: { color: '#f78d1e', backgroundColor: '#003e7e' }, className: 'email-detail-token' }]);
  assert(!token.includes('style=') && !token.includes('email-detail-token') && !token.includes('#f78d1e') && !token.includes('#003e7e'),
    'Editor bubble colors must not become styling in the delivered email');
  const styledMetadata = render([{ tag: 'p', style: { textAlign: 'center' }, children: [
    { tag: 'span', style: { color: '#003e7e' }, children: [{ token: 'isbn' }] }
  ] }]);
  assert(!styledMetadata.includes('<xsl:if ') && declarations(styledMetadata, 'p')['text-align'] === 'center'
    && declarations(styledMetadata, 'span').color === '#003e7e',
  'Formatting around metadata retains its styles without an automatic empty-value guard');
  const state = {
    letterType, loginMethod: 'saml', departmentEmail: 'ill@example.edu', downloadLinkText: 'View Digital Item', emailBody: JSON.stringify(body)
  };
  const xsl = await generator.getTemplateText(state);
  assert(xsl.replace(/>\s+</g, '><').includes(compiled.replace(/>\s+</g, '><')) && /<xsl:call-template name="lastFooter"\s*\/>/.test(xsl),
    'The fully generated notification must include edited formatting and preserve its library footer');
}

function validateAlmaLabels(generator) {
  const editor = generator.window.EmailEditor.create({letterId:'label-check'});
  assert.equal(editor.almaLabelCaption('your_request'), 'Your Request Label');
  assert.equal(editor.almaLabelCaption('TITLE'), 'Title Label');
  const parts = plain(editor.splitAlmaLabels('Before @@title@@: @@your_request@@.'));
  assert.deepEqual(parts, [{text:'Before '},{label:'title'},{text:': '},{label:'your_request'},{text:'.'}], 'Alma markers must be split individually without swallowing neighbouring wording or punctuation');
  const markup = editor.renderEmailBody(JSON.stringify(parts), {});
  assert(markup.includes('@@title@@') && markup.includes('@@your_request@@') && !markup.includes('Title Label') && !markup.includes('email-label-token'), 'Export must preserve Alma label keys without editor decorations');
  assert.equal(editor.validateMessage({emailBody:JSON.stringify([{label:'title'}])}), null, 'An Alma label must count as message content');
  assert(!editor.renderEmailBody(JSON.stringify([{label:'<script>unsafe</script>'}]), {}).includes('unsafe'), 'Invalid label keys must not inject markup');
}

function validateSharedEmailSetup() {
  const submit = {dataset:{}, setAttribute() {}};
  const context = vm.createContext({window:{}, document:{querySelector() {return submit;}}, Event:class {constructor(type) {this.type=type;}}});
  vm.runInContext(fs.readFileSync(path.join(projectRoot, 'shared/email-editor.js'), 'utf8'), context);
  const selected = {value:'first'};
  const mounts = [];
  function make(id) {
    const editor = context.window.EmailEditor.create({letterId:id, defaultTemplateFile:id+'.xsl'});
    const step = {hidden:true, focus() {this.focused=true;}};
    const choice = {value:'no', setAttribute() {}};
    const error = {hidden:true};
    const input = {focus() {this.focused=true;}};
    const inputs = {hidden:true};
    const listeners = {};
    let applications = 0;
    const question = {
      closest(selector) {return selector.includes('"'+id+'"') ? this : null;},
      querySelector(selector) {
        return {'[data-email-use-sources]':choice, '[data-email-source-error]':error,
          '[data-email-existing-xsl]':input, '[data-email-source-inputs]':inputs,
          '[data-email-apply-sources]':{click() {applications++; mount.emit('email-sources-applied', question);}}}[selector];
      }
    };
    const mount = {
      querySelector(selector) {
        if (selector.includes('.email-message-editor')) return null;
        return selector.includes('data-email-editor-step') ? step : question;
      },
      closest() {return {elements:{letterType:selected}};},
      addEventListener(type, fn) {(listeners[type] ||= []).push(fn);},
      dispatchEvent() {},
      emit(type, target) {for (const fn of listeners[type] || []) fn({target});}
    };
    editor.initializeQuestions(mount);
    const result = {editor, step, choice, error, input, mount, get applications() {return applications;}};
    mounts.push(result);
    return result;
  }
  const first=make('first'), second=make('second');
  assert(first.step.hidden && second.step.hidden, 'The unconfigured full editor waits for setup submission');
  first.choice.value='';
  assert(first.editor.handleFormSubmit().issue && first.step.hidden, 'A source choice is required');
  first.choice.value='no';
  assert(first.editor.handleFormSubmit().handled && !first.step.hidden && first.step.focused, 'Submitting No opens and focuses the default message');
  assert.equal(submit.textContent, 'Generate XSL');
  second.editor.syncQuestions({letterType:'first'});
  assert.equal(submit.textContent, 'Generate XSL', 'An inactive email cannot reset the active submit button');
  assert(second.step.hidden && !first.editor.handleFormSubmit().handled, 'The second submission generates XSL and other letters stay closed');
  selected.value='second';
  for (const item of mounts) item.editor.syncQuestions({letterType:'second'});
  assert(first.step.hidden && second.step.hidden && submit.textContent==='Submit', 'Switching letters retains independent setup state');
  second.choice.value='yes';
  second.error.hidden=false;
  assert(second.editor.handleFormSubmit().handled && second.step.hidden && second.input.focused, 'Invalid pasted sources keep the editor closed');
  second.error.hidden=true;
  second.editor.handleFormSubmit();
  assert(!second.step.hidden && second.applications===2, 'Yes applies the sources before opening the editor');
  second.mount.emit('change', second.mount.querySelector('[data-email-source-question]'));
  assert(second.step.hidden && submit.textContent==='Submit', 'Changing setup requires submission again');
  first.editor.resetQuestions();
  selected.value='first';
  first.editor.syncQuestions({letterType:'first'});
  assert(first.step.hidden && first.choice.value==='no', 'Reset closes setup and restores the default answer');
}

function validateReusableEmailEditor(generator) {
  validateSharedEmailSetup();
  const template = fs.readFileSync(path.join(projectRoot, 'shared/email-editor.html'), 'utf8');
  const make = (letterId, path) => generator.window.EmailEditor.create({
    letterId, defaultEmailBody: JSON.stringify([{tag: 'p', children: [{text: 'A general notification'}]}]),
    metadataTokens: {title: {label: 'Title', paths: [path]}}
  });
  const first = make('example-email-one', 'notification_data/first_title');
  const second = make('example-email-two', 'notification_data/second_title');
  const questions = editor => editor.composeQuestions('<template data-letter-questions><div data-email-editor></div></template>', template);
  for (const editor of [first, second]) {
    const html = questions(editor);
    assert(html.includes('data-email-insert="custom-link"'), 'Every email editor offers a basic Link insert');
    assert(html.includes('aria-label="Insert barcodes"') && ['barcode-item','barcode-external','barcode-internal'].every(token=>html.includes('data-email-insert="'+token+'"')), 'Every shared editor includes the three barcode inserts');
    assert(html.includes('data-email-insert="alma-logo"'), 'Every shared editor offers the Alma Logo insert');
    assert(html.includes('data-email-insert="hosted-image"'), 'Every shared editor offers a hosted Image insert');
    assert(['shipping-label','return-label'].every(token=>html.includes('data-email-insert="'+token+'"')), 'Every shared editor offers Shipping Label and Return Label inserts');
    assert.equal(editor.renderEmailBody(JSON.stringify([{token:'alma-logo'}]),{}),'<img src="cid:logo.jpg" alt="logo"/>');
    assert(html.includes('aria-label="Insert dates"') && ['date-today-usa','date-today-europe','date-today-readable-usa','date-today-readable-europe'].every(token=>html.includes('data-email-insert="'+token+'"')), 'Every shared editor offers all four date formats');
    assert.equal(editor.previewFormat, 'email');
    assert.deepEqual(Array.from(editor.stateFields), ['emailBody']);
    assert(html.includes('data-email-editor-step=') && /data-email-use-sources required/.test(html), 'The full editor retains the source question and hidden editor step');
    assert.equal(editor.validateState({emailBody:editor.defaultEmailBody}), null);
    assert(!/deliverySignIn|loginMethod|downloadLinkText|download-link|Local \/ LDAP|SAML|CAS/.test(html),
      'General email editors must not include digital-delivery questions or download inserts');
    assert.deepEqual(controls(html).map(control => control.attributes['data-email-add-condition']).filter(Boolean),
      ['if', 'choose', 'visual', 'helper', 'computed', 'image', 'block', 'call', 'spacer', 'repeat', 'xpath'],
      'The shared editor retains all basic and advanced condition tools');
    assert(html.includes('data-email-table') && html.includes('data-email-color-trigger'), 'General emails must retain the complete formatting interface');
    assert.equal(editor.validateMessage({emailBody: editor.defaultEmailBody}), null, 'General email content must validate without login settings');
    assert(editor.validateMessage({emailBody: '[]'}), 'The shared editor must still reject an empty message');
  }
  const ids = html => Array.from(html.matchAll(/\bid="([^"]+)"/g), match => match[1]);
  assert(!ids(questions(first)).some(id => ids(questions(second)).includes(id)), 'Multiple editor instances must have unique accessibility IDs');
  const body = JSON.stringify([{tag: 'p', children: [{token: 'title'}]}]);
  assert(first.renderEmailBody(body, {}).includes('notification_data/first_title') && !first.renderEmailBody(body, {}).includes('second_title'), 'One email must retain its own XML mapping');
  assert(second.renderEmailBody(body, {}).includes('notification_data/second_title'), 'A second email must use its independent XML mapping');
}

function validateEmailColorPalettes(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  const palette = Array.from(module.colorPalette);
  assert.equal(palette.length, 56, 'The color picker must offer the curated theme, neutral, and color-family swatches');
  const paletteGroups = plain(module.colorPaletteGroups);
  assert(paletteGroups.every(group => group.label && group.colors.length), 'Each color section must have a label and selectable colors');
  assert.deepEqual(paletteGroups.flatMap(group => group.colors), palette,
    'The grouped picker must expose every preset color in its displayed order');
  assert.equal(new Set(palette).size, palette.length, 'Color swatches must not contain duplicate values');
  assert(palette.every(color => /^#[0-9a-f]{6}$/.test(color)), 'Every preset color must be a safe, canonical hex value');
  for (const color of ['#000000', '#ffffff', '#003e7e', '#f78d1e', '#242424', '#fff176']) {
    assert(palette.includes(color), `The palette must offer the existing or default color ${color}`);
  }
  for (const color of palette) {
    const compiled = module.renderEmailBody(JSON.stringify([
      { tag: 'span', style: { color, backgroundColor: color }, children: [{ text: 'Swatch sample' }] }
    ]), {});
    assert(compiled.includes(`color:${color};`) && compiled.includes(`background-color:${color};`),
      `${color}: selected text and highlight swatches must survive email export`);
  }

  const markup = readQuestions(letterType);
  assert(!/<input\b[^>]*type="color"/i.test(markup), 'Color selection must use swatches instead of a native color picker');
  const formControls = controls(markup);
  for (const [command, label, inputName, resetText] of [
    ['foreColor', 'Text color', 'emailEditorTextColor', 'Default text color'],
    ['hiliteColor', 'Highlight color', 'emailEditorHighlightColor', 'No highlight']
  ]) {
    const trigger = formControls.find(control => control.attributes['data-email-color-trigger'] === command);
    assert(trigger && trigger.tag === 'button', `${label}: provide an accessible toolbar button`);
    assert.equal(trigger.attributes['aria-label'], label, `${label}: keep the familiar color-control name`);
    assert.equal(trigger.attributes['aria-haspopup'], 'dialog', `${label}: announce the swatch popup`);
    assert.equal(trigger.attributes['aria-expanded'], 'false', `${label}: the popup must begin closed`);
    const popup = Array.from(markup.matchAll(/<div\b([^>]*\bdata-email-color-palette="([^"]+)"[^>]*)>/g))
      .find(match => match[2] === command);
    assert(popup, `${label}: provide a swatch palette`);
    const popupAttributes = attributes(popup[1]);
    assert.equal(popupAttributes.role, 'dialog', `${label}: expose the popup as a dialog`);
    assert.equal(popupAttributes['aria-label'], `${label} palette`, `${label}: name the swatch dialog`);
    assert.equal(popupAttributes.id, trigger.attributes['aria-controls'], `${label}: connect the trigger to its dialog`);
    assert(popupAttributes.hidden, `${label}: keep the palette hidden until requested`);
    const swatchLabel = command === 'foreColor' ? 'Preset text colors' : 'Preset highlight colors';
    assert(markup.includes(`class="email-color-swatches" role="radiogroup" aria-label="${swatchLabel}"`),
      `${label}: expose the preset swatches as a named radio group`);
    const custom = formControls.find(control => control.attributes.name === inputName);
    assert(custom && custom.tag === 'input' && custom.attributes.type === 'text',
      `${label}: allow a custom hex color without opening a native picker`);
    assert.equal(custom.attributes['data-email-custom-color'], command, `${label}: custom colors must use the matching command`);
    assert(formControls.some(control => control.attributes['data-email-color-reset'] === command && control.text === resetText),
      `${label}: provide the appropriate default or no-highlight action`);
    assert(formControls.some(control => control.attributes['data-email-apply-color'] === command),
      `${label}: provide a custom-color apply control`);
  }
}

async function validateEmailTemplateRegions(generator) {
  const letterType = 'document-delivery-notification-letter';
  const module = generator.window.letterModules[letterType];
  const detect = source => plain(module.detectTemplateRegions(source));
  const cases = [
    ['header and footer calls', '<xsl:call-template name="head"/><xsl:call-template name="lastFooter" />', true, true],
    ['header only', "<xsl:call-template name='header' />", true, false],
    ['footer only', "<xsl:call-template name='footer' />", false, true],
    ['alternate prefix and attribute spacing', "<t:call-template name = 'letterHeader' /><t:call-template\n name = 'letterFooter' />", true, true],
    ['case-insensitive template names', '<xsl:call-template name="LETTERHEADER"/><xsl:call-template name="LASTFOOTER"/>', true, true],
    ['comments are not active calls', '<!-- <xsl:call-template name="head"/>\n<xsl:call-template name="lastFooter"/> -->', false, false],
    ['CDATA is literal text', '<![CDATA[<xsl:call-template name="head"/><xsl:call-template name="lastFooter"/>]]>', false, false],
    ['unused includes and definitions', '<xsl:include href="header.xsl"/><xsl:include href="footer.xsl"/><xsl:template name="head"/><xsl:template name="lastFooter"/>', false, false],
    ['unrelated calls and HTML tags', '<head/><header/><footer/><xsl:call-template name="bodyStyleCss"/><xsl:call-template name="headExtra"/>', false, false],
    ['unprefixed literal tags', '<call-template name="head"/><call-template name="lastFooter"/>', false, false],
    ['no shared sections', '', false, false]
  ];
  for (const [name, source, header, footer] of cases) {
    assert.deepEqual(detect(source), { header, footer }, `${name}: editor placeholders must reflect active shared-section calls`);
  }
  const source = fs.readFileSync(path.join(projectRoot, module.definition.templateFile), 'utf8');
  assert.deepEqual(detect(source), { header: true, footer: true }, 'The supplied default XSL must expose its header and footer');

  const markup = readQuestions(letterType);
  const editor = /<div\b[^>]*class="email-message-editor"[^>]*>\s*<\/div>/.exec(markup);
  assert(editor, 'The message must keep its own editable body element');
  const header = /<div\b[^>]*data-email-template-region="header"[^>]*>/.exec(markup);
  const footer = /<div\b[^>]*data-email-template-region="footer"[^>]*>/.exec(markup);
  assert(header && footer && header.index < editor.index && footer.index > editor.index + editor[0].length,
    'Header and Footer placeholders must be fixed siblings outside the editable body');
  assert(/\bhidden\b/.test(header[0]) && /\bhidden\b/.test(footer[0]),
    'Shared-section placeholders must stay hidden until the source XSL has been inspected');
  assert(/role="note"/.test(header[0]) && /role="note"/.test(footer[0]),
    'Fixed shared-section indicators must be announced as notes, not editable text');
  const state = { letterType, loginMethod: 'saml', departmentEmail: 'ill@example.edu',
    downloadLinkText: 'View Digital Item', emailBody: module.defaultEmailBody };
  const xsl = await generator.getTemplateText(state);
  assert(xsl.includes('<xsl:call-template name="head"') && xsl.includes('<xsl:call-template name="lastFooter"'),
    'Editor placeholders must preserve the actual header and footer calls in the generated letter');
  assert(!/data-email-template-region|email-template-region/.test(xsl),
    'Editor-only Header and Footer bubbles must never be exported as email body content');
}

function validateXslFormatting(generator) {
  const format = generator.window.EmailEditor.formatXsl;
  const input = '<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform"><xsl:template match="/"><p><xsl:text>Hello </xsl:text><xsl:value-of select="notification_data/first_name"/><xsl:text> </xsl:text><xsl:value-of select="notification_data/last_name"/></p></xsl:template></xsl:stylesheet>';
  const output = format(input);
  assert(output.includes('\n  <xsl:template match="/">\n    <p>\n      <xsl:text>Hello </xsl:text>'), 'Generated XSL must use nested two-space indentation');
  assert(output.includes('<xsl:text> </xsl:text>'), 'Formatting must preserve explicit greeting spaces');
  assert.equal(format(output), output, 'Formatting must be stable when applied again');
  for (const content of ['<p>Hello <strong>reader</strong>!</p>', '<p xml:space="preserve"> <strong>reader</strong> </p>', '<xsl:text>  \n  </xsl:text>', '<script><![CDATA[if (a < b) { call(); }]]></script>', '<xsl:if test="3 > 2"><p>Yes</p></xsl:if>']) {
    const formatted = format('<root>' + content + '</root>');
    if (!content.startsWith('<xsl:if')) assert(formatted.includes(content), 'Mixed content, preserved whitespace, and CDATA must remain intact');
    else assert(formatted.includes('test="3 > 2"'), 'Greater-than signs in quoted attributes are not tag boundaries');
  }
  const declaration = '<?xml version="1.0"?><!DOCTYPE root [<!ENTITY greeting "hello > world">]><root><p>&greeting;</p></root>';
  assert(format(declaration).includes('<!DOCTYPE root [<!ENTITY greeting "hello > world">]>'), 'XML declarations and internal DTDs must remain intact');
  assert.equal(format('<root><p></root>'), '<root><p></root>', 'Malformed input must be returned intact');
}

function validateCleanEmailOutput(generator) {
  const editor = generator.window.letterModules['document-delivery-notification-letter'];
  const render = nodes => editor.renderEmailBody(JSON.stringify(nodes), {});
  assert.equal(render([{tag:'p',children:[{text:'Hello '},{token:'patron-first-name'},{text:','}]}]), '<p>Hello <xsl:value-of select="notification_data/user_for_printing/first_name"/>,</p>', 'A simple greeting must compile to straightforward paragraph text and one XML value');
  assert.equal(render([{tag:'p',children:[{label:'title'},{text:': '},{token:'item-title'}]}]), '<p>@@title@@: <xsl:value-of select="notification_data/phys_item_display/title"/></p>', 'Alma labels remain plain markers beside their XML values');
  const conditional = render([{condition:{field:'item-title',operator:'notEmpty',value:''},children:[{tag:'p',children:[{token:'item-title'}]}]}]);
  assert.equal(conditional, '<xsl:if test="normalize-space(notification_data/phys_item_display/title) != \'\'"><p><xsl:value-of select="notification_data/phys_item_display/title"/></p></xsl:if>', 'Explicit conditions use readable quotes and add no duplicate checks or helper variables');
}

function validateEditorAttribution(generator) {
  const note='This Alma Letter XSL was edited using the Alma Letter Rich Text Editor developed by Christopher Lee at California State University using GPT Codex. To contact Chris, please email him at cwlee@calstate.edu.';
  const root='<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform" version="1.0"><xsl:template match="/"><p>Hello</p></xsl:template></xsl:stylesheet>';
  for(const source of [root,'<?xml version="1.0"?>'+root,'<?xml version="1.0"?>\r\n'+root,'\uFEFF<?xml version="1.0"?>\n'+root]) {
    const generated=generator.addEditorAttribution(source);
    assert.equal(generated.split(note).length-1,1,'Generated XSL has the exact attribution once');
    assert(generated.indexOf(note)<generated.indexOf('<xsl:stylesheet'),'Attribution is an XSL comment outside the letter body');
    assert(generated.endsWith(root),'Attribution must not rewrite the original stylesheet');
    assert.equal(generator.addEditorAttribution(generated),generated,'Re-exporting credited XSL cannot duplicate the note');
    if(source.includes('<?xml')) assert(generated.indexOf('<?xml')<generated.indexOf('<!--'),'The XML declaration stays first');
  }
  const reflowed='<!-- '+note.replace('developed by','developed\nby')+' -->\n'+root;
  assert.equal(generator.addEditorAttribution(reflowed),reflowed,'Reformatted existing attribution comments are recognized');
}

async function run() {
  validateForms();
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  const generator = loadGenerator();
  validateXslFormatting(generator);
  validateEditorAttribution(generator);
  validateCleanEmailOutput(generator);
  const delivery = generator.window.letterModules['document-delivery-notification-letter'];
  const originalGetter = delivery.getUnchangedTemplate;
  const untouchedXsl = '<?xml version="1.0"?>\r\n<xsl:stylesheet xmlns:xsl="http://www.w3.org/1999/XSL/Transform">  <!-- original spacing -->\r\n</xsl:stylesheet>\r\n';
  delivery.getUnchangedTemplate = () => untouchedXsl;
  assert.equal(await generator.getTemplateText({letterType:'document-delivery-notification-letter'}), generator.addEditorAttribution(untouchedXsl), 'The final output path adds attribution while preserving the original stylesheet and formatting');
  delivery.getUnchangedTemplate = originalGetter;
  await validateEmailBodyEditor(generator);
  validateSimplifiedEmails(generator);
  validateEmailMetadata(generator);
  validateEmailMisc(generator);
  await validateDownloadLinkText(generator);
  await validateEmailFormatting(generator);
  validateAlmaLabels(generator);
  validateReusableEmailEditor(generator);
  validateEmailColorPalettes(generator);
  await validateEmailTemplateRegions(generator);
  const failures = [];
  for (const testCase of fixture.cases) {
    const actual = await measureCase(generator, testCase);
    for (const kind of ['xsl', 'previewXsl']) {
      if (actual[kind] !== expectedOutput(generator, testCase)[kind]) failures.push(`${testCase.name}: ${kind} changed`);
    }
  }
  const original=await generator.getTemplateText({letterType:'document-delivery-notification-letter'});
  for (const method of ['local','saml','cas']) assert(original.includes('notification_data/download_url_'+method),'An unchanged letter retains all original login sections');
  assert.equal(failures.length, 0, `Generated letter output must match the approved baseline:\n${failures.join('\n')}`);
  await validateFormState(fixture);
  console.log(`Behavior validation passed (${fixture.cases.length} configurations through both direct state and actual form controls, generated and preview XSL, Document Delivery form, shared rich text editor, and module isolation).`);
}

if (require.main === module) {
  run().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}

module.exports = { loadGenerator, measureCase, getFormSignature, validateForms, readQuestions };
