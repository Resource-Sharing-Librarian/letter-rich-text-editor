const form = document.querySelector('#builder-form');
const preview = document.querySelector('#xsl-preview');
const xslLineCount = document.querySelector('#xsl-line-count');
const renderedPreview = document.querySelector('#rendered-preview');
const resetButton = document.querySelector('#reset-button');
const copyXslButton = document.querySelector('#copy-xsl-button');
const downloadXslButton = document.querySelector('#download-xsl-button');
const generateAccessibilityStatementButton = document.querySelector('#generate-accessibility-statement-button');
const previewSampleButtons = Array.from(document.querySelectorAll('[data-preview-sample]'));
const defaultPreviewButtonLabels = new Map(previewSampleButtons.map(button => [button, {
  text: button.textContent,
  ariaLabel: button.getAttribute('aria-label')
}]));
const metadataSelectAllButtons = Array.from(document.querySelectorAll('.metadata-select-all'));
const letterSpecificQuestions = document.querySelector('#letter-specific-questions');
const letterQuestionGroups = Array.from(document.querySelectorAll('[data-letter-question]'));
const dependentQuestionGroups = Array.from(document.querySelectorAll('[data-dependent-question]'));
const additionalPodFieldContainers = Array.from(document.querySelectorAll('.additional-pod-fields'));
const templateCache = {};
const templateSourceRequests = {};
const sampleXmlCache = {};
let toastTimeoutId = null;
let fieldErrorIdCounter = 0;
let selectedPreviewSample = 'book';
let letterPreviewEpoch=0;
let disposeLetterPreview=null;
const PREVIEW_PAGE_WIDTH = 816;
const PREVIEW_PAGE_HEIGHT = 1056;
const PREVIEW_PAGE_MARGIN = 48;
const LANDSCAPE_PREVIEW_PAGE_WIDTH = 1056;
const LANDSCAPE_PREVIEW_PAGE_HEIGHT = 816;
const LANDSCAPE_BOOK_WRAP_PREVIEW_PAGE_MARGIN = 24;
const ALMA_CONFIGURED_LOGO_SRC = 'cid:logo.jpg';
const PREVIEW_ALMA_LOGO_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="280" height="96" viewBox="0 0 280 96">
  <rect width="280" height="96" fill="#f7f9fb" stroke="#9aa7b2" stroke-width="2"/>
  <text x="140" y="42" text-anchor="middle" font-family="Arial, sans-serif" font-size="18" font-weight="700" fill="#243447">Library Logo</text>
  <text x="140" y="66" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#52616d">Configured in Alma</text>
</svg>
`)}`;
  const PREVIEW_GROUP_QUALIFIER_BARCODE_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="224" height="104" viewBox="0 0 224 104">
  <rect width="224" height="104" fill="#fff"/>
  <g fill="#111">
    <rect x="12" y="10" width="2" height="66"/>
    <rect x="16" y="10" width="1" height="66"/>
    <rect x="20" y="10" width="3" height="66"/>
    <rect x="26" y="10" width="2" height="66"/>
    <rect x="31" y="10" width="1" height="66"/>
    <rect x="35" y="10" width="4" height="66"/>
    <rect x="42" y="10" width="2" height="66"/>
    <rect x="47" y="10" width="1" height="66"/>
    <rect x="50" y="10" width="3" height="66"/>
    <rect x="56" y="10" width="2" height="66"/>
    <rect x="61" y="10" width="1" height="66"/>
    <rect x="65" y="10" width="4" height="66"/>
    <rect x="72" y="10" width="2" height="66"/>
    <rect x="76" y="10" width="1" height="66"/>
    <rect x="80" y="10" width="3" height="66"/>
    <rect x="86" y="10" width="2" height="66"/>
    <rect x="91" y="10" width="1" height="66"/>
    <rect x="95" y="10" width="4" height="66"/>
    <rect x="102" y="10" width="2" height="66"/>
    <rect x="107" y="10" width="1" height="66"/>
    <rect x="110" y="10" width="3" height="66"/>
    <rect x="116" y="10" width="2" height="66"/>
    <rect x="121" y="10" width="1" height="66"/>
    <rect x="125" y="10" width="4" height="66"/>
    <rect x="132" y="10" width="2" height="66"/>
    <rect x="136" y="10" width="1" height="66"/>
    <rect x="140" y="10" width="3" height="66"/>
    <rect x="146" y="10" width="2" height="66"/>
    <rect x="151" y="10" width="1" height="66"/>
    <rect x="155" y="10" width="4" height="66"/>
    <rect x="162" y="10" width="2" height="66"/>
    <rect x="167" y="10" width="1" height="66"/>
    <rect x="170" y="10" width="3" height="66"/>
    <rect x="176" y="10" width="2" height="66"/>
    <rect x="181" y="10" width="1" height="66"/>
    <rect x="185" y="10" width="4" height="66"/>
    <rect x="192" y="10" width="2" height="66"/>
    <rect x="197" y="10" width="1" height="66"/>
    <rect x="200" y="10" width="3" height="66"/>
    <rect x="206" y="10" width="2" height="66"/>
  </g>
  <text x="112" y="92" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#111">01MCU0000001</text>
  </svg>
  `)}`;

  Array.from(letterSpecificQuestions.querySelectorAll('input, select, textarea')).forEach((field) => {
    field.dataset.defaultRequired = field.required ? 'true' : 'false';
  });
const PREVIEW_INTERNAL_ID_BARCODE_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="224" height="104" viewBox="0 0 224 104">
  <rect width="224" height="104" fill="#fff"/>
  <g fill="#111">
    <rect x="12" y="10" width="2" height="66"/>
    <rect x="16" y="10" width="1" height="66"/>
    <rect x="20" y="10" width="3" height="66"/>
    <rect x="26" y="10" width="2" height="66"/>
    <rect x="31" y="10" width="1" height="66"/>
    <rect x="35" y="10" width="4" height="66"/>
    <rect x="42" y="10" width="2" height="66"/>
    <rect x="47" y="10" width="1" height="66"/>
    <rect x="50" y="10" width="3" height="66"/>
    <rect x="56" y="10" width="2" height="66"/>
    <rect x="61" y="10" width="1" height="66"/>
    <rect x="65" y="10" width="4" height="66"/>
    <rect x="72" y="10" width="2" height="66"/>
    <rect x="76" y="10" width="1" height="66"/>
    <rect x="80" y="10" width="3" height="66"/>
    <rect x="86" y="10" width="2" height="66"/>
    <rect x="91" y="10" width="1" height="66"/>
    <rect x="95" y="10" width="4" height="66"/>
    <rect x="102" y="10" width="2" height="66"/>
    <rect x="107" y="10" width="1" height="66"/>
    <rect x="110" y="10" width="3" height="66"/>
    <rect x="116" y="10" width="2" height="66"/>
    <rect x="121" y="10" width="1" height="66"/>
    <rect x="125" y="10" width="4" height="66"/>
    <rect x="132" y="10" width="2" height="66"/>
    <rect x="136" y="10" width="1" height="66"/>
    <rect x="140" y="10" width="3" height="66"/>
    <rect x="146" y="10" width="2" height="66"/>
    <rect x="151" y="10" width="1" height="66"/>
    <rect x="155" y="10" width="4" height="66"/>
    <rect x="162" y="10" width="2" height="66"/>
    <rect x="167" y="10" width="1" height="66"/>
    <rect x="170" y="10" width="3" height="66"/>
    <rect x="176" y="10" width="2" height="66"/>
    <rect x="181" y="10" width="1" height="66"/>
    <rect x="185" y="10" width="4" height="66"/>
    <rect x="192" y="10" width="2" height="66"/>
    <rect x="197" y="10" width="1" height="66"/>
    <rect x="200" y="10" width="3" height="66"/>
    <rect x="206" y="10" width="2" height="66"/>
  </g>
  <text x="112" y="92" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#111">000000000000001</text>
</svg>
`)}`;
const PREVIEW_ITEM_BARCODE_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="224" height="104" viewBox="0 0 224 104">
  <rect width="224" height="104" fill="#fff"/>
  <g fill="#111">
    <rect x="12" y="10" width="4" height="66"/>
    <rect x="19" y="10" width="1" height="66"/>
    <rect x="24" y="10" width="3" height="66"/>
    <rect x="31" y="10" width="2" height="66"/>
    <rect x="38" y="10" width="1" height="66"/>
    <rect x="43" y="10" width="4" height="66"/>
    <rect x="52" y="10" width="2" height="66"/>
    <rect x="58" y="10" width="3" height="66"/>
    <rect x="66" y="10" width="1" height="66"/>
    <rect x="71" y="10" width="2" height="66"/>
    <rect x="78" y="10" width="4" height="66"/>
    <rect x="86" y="10" width="1" height="66"/>
    <rect x="91" y="10" width="3" height="66"/>
    <rect x="99" y="10" width="2" height="66"/>
    <rect x="106" y="10" width="1" height="66"/>
    <rect x="111" y="10" width="4" height="66"/>
    <rect x="120" y="10" width="2" height="66"/>
    <rect x="126" y="10" width="3" height="66"/>
    <rect x="134" y="10" width="1" height="66"/>
    <rect x="139" y="10" width="2" height="66"/>
    <rect x="146" y="10" width="4" height="66"/>
    <rect x="154" y="10" width="1" height="66"/>
    <rect x="159" y="10" width="3" height="66"/>
    <rect x="167" y="10" width="2" height="66"/>
    <rect x="174" y="10" width="1" height="66"/>
    <rect x="179" y="10" width="4" height="66"/>
    <rect x="188" y="10" width="2" height="66"/>
    <rect x="194" y="10" width="3" height="66"/>
    <rect x="202" y="10" width="1" height="66"/>
    <rect x="207" y="10" width="3" height="66"/>
  </g>
  <text x="112" y="92" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#111">987654321</text>
</svg>
`)}`;

Object.values(window.letterModules).forEach(module => module.initializeQuestions?.(letterSpecificQuestions, { loadTemplateSource }));
const letterDefinitions = Object.fromEntries(Object.entries(window.letterModules).map(([id, module]) => [id, module.definition]));
const defaultStates = Object.fromEntries(Object.keys(window.letterModules).map(id => [id, readStateForLetter(id)]));

function getNamedFields(fieldName) {
  return Array.from(form.querySelectorAll(`[name="${fieldName}"]`));
}

function getActiveField(fieldName, selectedLetter) {
  const candidates = getNamedFields(fieldName);

  if (!candidates.length) {
    return null;
  }

  const visibleCandidate = candidates.find((field) => {
    const questionGroup = field.closest('[data-letter-question]');

    if (!questionGroup) {
      return true;
    }

    return questionAppliesToLetter(questionGroup, selectedLetter)
      && !questionGroup.hidden
      && questionGroup.style.display !== 'none';
  });

  if (visibleCandidate) {
    return visibleCandidate;
  }

  return candidates.find((field) => {
    const questionGroup = field.closest('[data-letter-question]');
    return !questionGroup || questionAppliesToLetter(questionGroup, selectedLetter);
  }) || null;
}

function getActiveFieldForElement(fieldName, dependentElement) {
  const selectedLetter = form.elements.letterType.value;
  const candidates = getNamedFields(fieldName);

  if (!candidates.length) {
    return null;
  }

  return candidates.find((field) => {
    const questionGroup = field.closest('[data-letter-question]');

    return questionGroup
      && questionAppliesToLetter(questionGroup, selectedLetter)
      && !questionGroup.hidden
      && questionGroup.style.display !== 'none';
  }) || getActiveField(fieldName, selectedLetter);
}

function getActiveFieldValue(fieldName, selectedLetter) {
  return getActiveField(fieldName, selectedLetter)?.value || '';
}

function getActiveMetadataOptions(selectedLetter) {
  return Array.from(form.querySelectorAll('input[name="metadataOptions"]:checked'))
    .filter((input) => {
      const questionGroup = input.closest('[data-letter-question]');

      return questionGroup
        && questionAppliesToLetter(questionGroup, selectedLetter)
        && !questionGroup.hidden
        && questionGroup.style.display !== 'none';
    })
    .map((input) => input.value);
}

function getAdditionalPreventSpecificPodNames(selectedLetter) {
  return Array.from(form.querySelectorAll('input[name="additionalPreventSpecificPodName"]'))
    .filter((input) => {
      const questionGroup = input.closest('[data-letter-question]');

      return questionGroup
        && questionAppliesToLetter(questionGroup, selectedLetter)
        && !questionGroup.hidden
        && questionGroup.style.display !== 'none';
    })
    .map((input) => input.value.trim())
    .filter(Boolean);
}

function readStateForLetter(selectedLetter) {
  const module = getLetterModule(selectedLetter);
  let state = Object.fromEntries((module?.stateFields || []).map(name => [name, getActiveFieldValue(name, selectedLetter)]));
  state = {
    ...state,
    libraryName: '',
    letterType: selectedLetter,
    metadataOptions: getActiveMetadataOptions(selectedLetter),
    additionalPreventSpecificPodNames: getAdditionalPreventSpecificPodNames(selectedLetter)
  };
  for (const name of module?.trimFields || []) state[name] = (state[name] || '').trim();
  return module?.normalizeState?.(state) || state;
}

function readFormState() {
  return readStateForLetter(form.elements.letterType.value);
}

function resetLetterFields({restoreSources = false} = {}) {
  Object.entries(defaultStates).forEach(([letterId, state]) => {
    for (const name of getLetterModule(letterId).stateFields) {
      getNamedFields(name).filter(field => field.closest('[data-letter-question]')?.dataset.letterQuestion === letterId)
        .forEach(field => { field.value = state[name]; });
    }
    getLetterModule(letterId).resetQuestions?.({restoreSources});
  });
}

function resetFormForLetterChange(nextLetterType = '') {
  resetLetterFields();

  form.querySelectorAll('input[name="metadataOptions"]').forEach((input) => {
    input.checked = false;
  });

  form.elements.letterType.value = nextLetterType;
  syncLetterSpecificQuestions();
  syncSelectedPreviewSample();
  syncPreviewSampleButtons();
  preview.textContent = '';
  renderedPreview.innerHTML = '';
}

function escapeXml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function slugify(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getLetterDefinition(letterType) {
  return letterDefinitions[letterType] || Object.values(letterDefinitions)[0];
}

function getLetterModule(letterType) {
  return window.letterModules?.[letterType] || null;
}

function getAllowedPreviewSamples(letterType) {
  const module = getLetterModule(letterType);
  return module?.getAllowedPreviewSamples(readStateForLetter(letterType)) || ['book'];
}

function questionAppliesToLetter(element, selectedLetter) {
  const letters = (element.dataset.letterQuestion || '')
    .split(/\s+/)
    .filter(Boolean);

  return letters.includes(selectedLetter);
}

function ensureFieldErrorElement(field) {
  const container = field.closest('.field');

  if (!container) {
    return null;
  }

  let errorElement = container.querySelector('.field-error');

  if (errorElement) {
    return errorElement;
  }

  errorElement = document.createElement('div');
  errorElement.className = 'field-error';
  errorElement.hidden = true;
  errorElement.id = `${field.name || 'field'}-error-${fieldErrorIdCounter += 1}`;
  container.appendChild(errorElement);
  return errorElement;
}

function clearFieldError(field) {
  if (!field) {
    return;
  }

  const errorElement = field.closest('.field')?.querySelector('.field-error');
  const describedBy = (field.getAttribute('aria-describedby') || '')
    .split(/\s+/)
    .filter(Boolean)
    .filter((token) => token !== errorElement?.id);

  field.removeAttribute('aria-invalid');

  if (describedBy.length) {
    field.setAttribute('aria-describedby', describedBy.join(' '));
  } else {
    field.removeAttribute('aria-describedby');
  }

  if (errorElement) {
    errorElement.hidden = true;
    errorElement.textContent = '';
  }
}

function setFieldError(field, message) {
  if (!field) {
    return;
  }

  const errorElement = ensureFieldErrorElement(field);

  if (!errorElement) {
    return;
  }

  errorElement.textContent = message;
  errorElement.hidden = false;
  field.setAttribute('aria-invalid', 'true');

  const describedBy = new Set((field.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
  describedBy.add(errorElement.id);
  field.setAttribute('aria-describedby', Array.from(describedBy).join(' '));
}

function clearAllFieldErrors() {
  form.querySelectorAll('input, select, textarea').forEach((field) => {
    clearFieldError(field);
  });
}

function getActiveAdditionalPodFields() {
  const selectedLetter = form.elements.letterType.value;

  return additionalPodFieldContainers.find((container) => (
    questionAppliesToLetter(container, selectedLetter)
    && !container.hidden
    && container.style.display !== 'none'
  )) || null;
}

function clearAdditionalPodFields() {
  additionalPodFieldContainers.forEach((container) => {
    container.innerHTML = '';
  });
}

function removeFollowingAdditionalPodEntries(entry) {
  let nextEntry = entry?.nextElementSibling;

  while (nextEntry) {
    const entryToRemove = nextEntry;
    nextEntry = nextEntry.nextElementSibling;
    entryToRemove.remove();
  }
}

function createAdditionalPodEntry() {
  const entry = document.createElement('div');
  entry.className = 'additional-pod-entry';

  entry.innerHTML = getLetterModule(form.elements.letterType.value).additionalPodEntryHtml;

  const input = entry.querySelector('input[name="additionalPreventSpecificPodName"]');
  const select = entry.querySelector('select[name="additionalPreventSpecificPods"]');

  input?.addEventListener('input', () => {
    clearFieldError(input);
    refreshGeneratedPreviewFromCurrentState();
  });

  select?.addEventListener('change', () => {
    clearFieldError(select);
    if (select.value === 'yes') {
      appendAdditionalPodEntry();
    } else {
      removeFollowingAdditionalPodEntries(entry);
    }
    refreshGeneratedPreviewFromCurrentState();
  });

  return entry;
}

function appendAdditionalPodEntry() {
  const additionalPodFields = getActiveAdditionalPodFields();

  if (!additionalPodFields) {
    return;
  }

  const lastSelect = additionalPodFields.querySelector('.additional-pod-entry:last-child select[name="additionalPreventSpecificPods"]');

  if (lastSelect && lastSelect.value === 'yes') {
    const lastEntry = lastSelect.closest('.additional-pod-entry');
    if (lastEntry?.nextElementSibling) {
      return;
    }
  }

  additionalPodFields.appendChild(createAdditionalPodEntry());
}

function syncMetadataButtonAccessibility() {
  metadataSelectAllButtons.forEach((button) => {
    const groupTitle = button.closest('.metadata-group')?.querySelector('h4')?.textContent?.trim();
    if (groupTitle) {
      button.setAttribute('aria-label', `Select all ${groupTitle}`);
    }
  });
}

function focusFirstVisibleDependentField(controllingFieldName) {
  const selectedLetter = form.elements.letterType.value;
  const dependentGroup = dependentQuestionGroups.find((element) => (
    element.dataset.dependentQuestion === controllingFieldName
    && questionAppliesToLetter(element, selectedLetter)
    && !element.hidden
  ));

  if (!dependentGroup) {
    return;
  }

  const firstFocusable = dependentGroup.querySelector('input, select, textarea, button');

  if (firstFocusable instanceof HTMLElement) {
    firstFocusable.focus();
  }
}

function syncQuestionsFromChange(controllingFieldName) {
  syncLetterSpecificQuestions();
  focusFirstVisibleDependentField(controllingFieldName);
}

function syncDependentQuestionAccessibility(selectedLetter) {
  const controlMap = new Map();

  dependentQuestionGroups.forEach((element, index) => {
    if (!element.id) {
      element.id = `dependent-question-${index + 1}`;
    }

    const controllingFieldName = element.dataset.dependentQuestion;
    const controllingField = form.elements[controllingFieldName];

    if (!controllingField || !questionAppliesToLetter(element, selectedLetter)) {
      return;
    }

    if (!controlMap.has(controllingFieldName)) {
      controlMap.set(controllingFieldName, []);
    }

    controlMap.get(controllingFieldName).push(element);
  });

  controlMap.forEach((elements, fieldName) => {
    const controllingField = elements
      .map((element) => getActiveFieldForElement(fieldName, element))
      .find(Boolean)
      || getActiveField(fieldName, selectedLetter);

    if (!controllingField) {
      return;
    }

    controllingField.setAttribute('aria-controls', elements.map((element) => element.id).join(' '));
    controllingField.setAttribute('aria-expanded', elements.some((element) => !element.hidden) ? 'true' : 'false');
  });
}

  function syncLetterSpecificQuestions() {
    const selectedLetter = form.elements.letterType.value;
    const hasLetter = Boolean(selectedLetter);
  letterSpecificQuestions.hidden = !hasLetter;
  letterSpecificQuestions.style.display = hasLetter ? '' : 'none';

  letterQuestionGroups.forEach((element) => {
    const isMatch = questionAppliesToLetter(element, selectedLetter);
    element.hidden = !isMatch;
    element.style.display = isMatch ? '' : 'none';
  });

    dependentQuestionGroups.forEach((element) => {
    const controllingField = getActiveFieldForElement(element.dataset.dependentQuestion, element)
      || getActiveField(element.dataset.dependentQuestion, selectedLetter);
    const expectedValue = element.dataset.dependentValue;
    const secondaryControllingField = element.dataset.dependentQuestionSecondary
      ? getActiveFieldForElement(element.dataset.dependentQuestionSecondary, element)
        || getActiveField(element.dataset.dependentQuestionSecondary, selectedLetter)
      : null;
    const secondaryExpectedValue = element.dataset.dependentValueSecondary;
    const shouldShow = hasLetter
      && questionAppliesToLetter(element, selectedLetter)
      && controllingField
      && controllingField.value === expectedValue;
    const shouldShowSecondary = !secondaryControllingField
      || secondaryControllingField.value === secondaryExpectedValue;

    element.hidden = !(shouldShow && shouldShowSecondary);
    element.style.display = shouldShow && shouldShowSecondary ? '' : 'none';

      if (element.hidden) {
        element.querySelectorAll('input, select, textarea').forEach((field) => clearFieldError(field));
      }
    });

    letterSpecificQuestions.querySelectorAll('input, select, textarea').forEach((field) => {
      const owningQuestion = field.closest('[data-dependent-question], [data-letter-question]');
      const defaultRequired = field.dataset.defaultRequired === 'true';
      const isVisible = hasLetter
        && owningQuestion
        && !owningQuestion.hidden
        && owningQuestion.style.display !== 'none';

      field.required = defaultRequired && isVisible;
    });

  const state = readFormState();
  Object.entries(window.letterModules).forEach(([letterId, module]) => {
    module.syncQuestions?.(state, name => getNamedFields(name).filter(field =>
      field.closest('[data-letter-question]')?.dataset.letterQuestion === letterId
    ));
  });

  syncDeliveryMode(Boolean(getLetterModule(selectedLetter)?.beginnerMode));
  syncDependentQuestionAccessibility(selectedLetter);
}



function applyTemplateReplacements(templateText, state) {
  const letterModule = getLetterModule(state.letterType);
  return letterModule.applyTemplateReplacements(templateText, state);
}

function normalizeXmlForParsing(text) {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/^\s+<\?xml/, '<?xml');
}

function buildPreviewSafeXsl(xslText, state) {
  return getLetterModule(state.letterType)?.buildPreviewSafeXsl?.(xslText, state) || xslText;
}

function buildLetterMetaChunk(state, definition) {
  return [
    `  <!-- Letter ${definition.code}: ${definition.shortName} -->`,
    `  <!-- Alma letter: ${definition.almaLetter} -->`,
    `  <xsl:variable name="libraryName" select="'${escapeXml(state.libraryName || 'My Library')}'"/>`,
    ''
  ].join('\n');
}

function assembleScaffoldXsl(state) {
  const definition = getLetterDefinition(state.letterType);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<xsl:stylesheet version="1.0"',
    '  xmlns:xsl="http://www.w3.org/1999/XSL/Transform">',
    buildLetterMetaChunk(state, definition),
    '  <xsl:template match="/">',
    '    <xsl:apply-templates select="notification_data"/>',
    '  </xsl:template>',
    '',
    '  <xsl:template match="notification_data">',
    '  </xsl:template>',
    '</xsl:stylesheet>'
  ].join('\n');
}

async function loadTemplateSource(templateFile) {
  if (Object.hasOwn(templateCache, templateFile)) return templateCache[templateFile];
  if (!templateSourceRequests[templateFile]) {
    templateSourceRequests[templateFile] = (async () => {
      const response = await fetch(templateFile, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Failed to load template: ${templateFile}`);
      const source = await response.text();
      templateCache[templateFile] = source;
      return source;
    })();
  }
  try {
    return await templateSourceRequests[templateFile];
  } finally {
    delete templateSourceRequests[templateFile];
  }
}

function addEditorAttribution(source) {
  const note = 'This Alma Letter XSL was edited using the Alma Letter Rich Text Editor developed by Christopher Lee at California State University using GPT Codex. To contact Chris, please email him at cwlee@calstate.edu.';
  if ((source.match(/<!--[\s\S]*?-->/g) || []).some(comment => comment.replace(/\s+/g, ' ').includes(note))) return source;
  const newline = source.includes('\r\n') ? '\r\n' : '\n';
  const comment = '<!--' + newline + note + newline + '-->' + newline;
  const declaration = source.match(/^\uFEFF?<\?xml[\s\S]*?\?>[ \t]*(?:\r\n|\n|\r)?/);
  if (declaration) {
    const prefix = declaration[0];
    return prefix + (/[\r\n]$/.test(prefix) ? '' : newline) + comment + source.slice(prefix.length);
  }
  const bom = source.startsWith('\uFEFF') ? '\uFEFF' : '';
  return bom + comment + source.slice(bom.length);
}

async function getTemplateText(state) {
  const unchanged = getLetterModule(state.letterType)?.getUnchangedTemplate?.(state);
  if (unchanged !== null && unchanged !== undefined) return addEditorAttribution(unchanged);
  const definition = getLetterDefinition(state.letterType);
  const templateFile = getLetterModule(state.letterType)?.getTemplateFile?.(state) || definition.templateFile;

  if (!templateFile) {
    return addEditorAttribution(applyTemplateReplacements(assembleScaffoldXsl(state), state));
  }

  const customSource = getLetterModule(state.letterType)?.getSessionTemplate?.();
  const xsl = applyTemplateReplacements(customSource || await loadTemplateSource(templateFile), state);
  return addEditorAttribution(getLetterModule(state.letterType)?.renderEmailBody ? window.EmailEditor.formatXsl(window.EmailEditor.cleanNamespaces(xsl)) : xsl);
}

function syncPreviewSampleButtons() {
  const state = readFormState();
  const module = getLetterModule(state.letterType);
  const allowedSamples = new Set(getAllowedPreviewSamples(state.letterType));
  previewSampleButtons.forEach(button => {
    const sampleType = button.dataset.previewSample || '';
    const isAllowed = allowedSamples.has(sampleType);
    const label = module?.getPreviewSampleLabel?.(sampleType, state) || defaultPreviewButtonLabels.get(button);
    if (label) {
      button.textContent = label.text;
      button.setAttribute('aria-label', label.ariaLabel);
    }
    button.hidden = !isAllowed;
    const isActive = isAllowed && sampleType === selectedPreviewSample;
    button.classList.toggle('is-active', isActive);
    button.setAttribute('aria-pressed', isActive ? 'true' : 'false');
  });
}

function syncSelectedPreviewSample() {
  const allowedSamples = getAllowedPreviewSamples(form.elements.letterType.value);

  if (!allowedSamples.includes(selectedPreviewSample)) {
    selectedPreviewSample = allowedSamples[0] || 'book';
  }
}

async function getSampleXml(sampleType = selectedPreviewSample, letterType = form.elements.letterType.value) {
  const customXml = getLetterModule(letterType)?.getSessionSampleXml?.();
  if (customXml) return customXml;
  const samples = getLetterModule(letterType)?.previewSamples || {};
  const sampleDefinition = samples[sampleType] || Object.values(samples)[0];

  if (sampleXmlCache[sampleDefinition.file]) {
    return sampleXmlCache[sampleDefinition.file];
  }

  const response = await fetch(sampleDefinition.file, { cache: 'no-store' });

  if (!response.ok) {
    throw new Error(`Failed to load ${sampleDefinition.label} sample XML`);
  }

  sampleXmlCache[sampleDefinition.file] = await response.text();
  return sampleXmlCache[sampleDefinition.file];
}

function applyLibraryNameToPreviewXml(xmlText, state) {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(normalizeXmlForParsing(xmlText), 'application/xml');

  if (xmlDoc.querySelector('parsererror')) {
    return xmlText;
  }

  return new XMLSerializer().serializeToString(xmlDoc);
}

function applyCurrentDateToPreviewXml(xmlText) {
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(normalizeXmlForParsing(xmlText), 'application/xml');

  if (xmlDoc.querySelector('parsererror')) {
    return xmlText;
  }

  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  const today = `${pad(now.getMonth() + 1)}/${pad(now.getDate())}/${now.getFullYear()}`;

    [
      'notification_data > borrowing_library_address > create_date',
      'notification_data > general_data > current_date',
      'notification_data > request > create_date',
      'notification_data > request > create_date_str',
      'notification_data > request > item_arrival_date',
      'notification_data > incoming_request > create_date',
      'notification_data > incoming_request > create_date_str',
      'notification_data > incoming_request > modification_date_str',
    'notification_data > incoming_request > print_slip_date',
    'notification_data > incoming_request > print_slip_date_dummy'
  ].forEach((selector) => {
    xmlDoc.querySelectorAll(selector).forEach((node) => {
      node.textContent = today;
    });
  });

  return new XMLSerializer().serializeToString(xmlDoc);
}

function formatPreviewPlaceholderLabel(token) {
  const acronymWords = new Set(['oclc', 'issn', 'isbn']);
  return token
    .split('_')
    .filter(Boolean)
    .map((word) => (acronymWords.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

function cleanPreviewPlaceholderLabels(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const pattern = /@@([a-zA-Z0-9_]+)@@/g;
  const textNodes = [];

  while (walker.nextNode()) {
    textNodes.push(walker.currentNode);
  }

  textNodes.forEach((node) => {
    if (!node.nodeValue || !pattern.test(node.nodeValue)) {
      pattern.lastIndex = 0;
      return;
    }

    pattern.lastIndex = 0;
    node.nodeValue = node.nodeValue.replace(pattern, (_, token) => formatPreviewPlaceholderLabel(token));
  });
}

function replacePreviewBarcodeImages(root, {preserveLayout=false} = {}) {
  root.querySelectorAll('img').forEach((image) => {
    const altText = (image.getAttribute('alt') || '').trim();
    const src = image.getAttribute('src') || '';
    const isAlmaLogo = src === ALMA_CONFIGURED_LOGO_SRC;
    const isInternalIdBarcode = src.includes('resource_sharing_request_id');
    const isItemBarcode = altText === 'Item Barcode' || src.includes('item_id_barcode') || /^cid:Barcode\d+\.png$/i.test(src);
    const isBorrowingReceiveBarcode = src.includes('Barcode.png') || altText === 'Barcode';
    const isShippingSlipBarcode = altText === 'Barcode1'
      || altText === 'qualifier'
      || src.includes('Barcode1')
      || src.includes('qualifier');
    const isPreviewBarcode = altText === 'group_qualifier'
      || altText === 'externalId'
      || src.includes('group_qualifier')
      || src.includes('externalId')
      || isItemBarcode
      || src.includes('resource_sharing_request_id')
      || isBorrowingReceiveBarcode
      || isShippingSlipBarcode;

    if (isAlmaLogo) {
      image.setAttribute('src', PREVIEW_ALMA_LOGO_SRC);
      image.setAttribute('alt', 'preview Alma-configured library logo');
      return;
    }

    if (!isPreviewBarcode) {
      return;
    }

    const previewBarcodeSrc = isItemBarcode
      ? PREVIEW_ITEM_BARCODE_SRC
      : isInternalIdBarcode
        ? PREVIEW_INTERNAL_ID_BARCODE_SRC
        : PREVIEW_GROUP_QUALIFIER_BARCODE_SRC;
    const previewBarcodeAlt = isItemBarcode
      ? 'preview item barcode 987654321'
      : isInternalIdBarcode
        ? 'preview internal id barcode'
        : 'preview barcode';

    image.setAttribute('src', previewBarcodeSrc);
    if(!preserveLayout || !image.hasAttribute('alt'))image.setAttribute('alt', previewBarcodeAlt);
    if(preserveLayout)return;
    image.setAttribute('width', '224');
    image.setAttribute('height', '104');
    image.style.width = '224px';
    image.style.maxWidth = '224px';
    image.style.height = '104px';
    image.style.display = 'block';
  });
}

function getPreviewPageMetrics(state) {
  const isLandscapeBookWrap = Boolean(getLetterModule(state.letterType)?.isLandscapeBookWrap?.(state));
  const pageWidth = isLandscapeBookWrap ? LANDSCAPE_PREVIEW_PAGE_WIDTH : PREVIEW_PAGE_WIDTH;
  const pageHeight = isLandscapeBookWrap ? LANDSCAPE_PREVIEW_PAGE_HEIGHT : PREVIEW_PAGE_HEIGHT;
  const pageMargin = isLandscapeBookWrap ? LANDSCAPE_BOOK_WRAP_PREVIEW_PAGE_MARGIN : PREVIEW_PAGE_MARGIN;

  return {
    isLandscapeBookWrap,
    pageWidth,
    pageHeight,
    pageMargin,
    contentWidth: pageWidth - (pageMargin * 2),
    contentHeight: pageHeight - (pageMargin * 2)
  };
}

function buildPaginatedPreview(container, state) {
  const sourceMarkup = container.innerHTML.trim();
  const hasSectionSplitLayout = container.classList.contains('section-split-layout');
  const metrics = getPreviewPageMetrics(state);

  if (!sourceMarkup) {
    return;
  }

  const measureHost = document.createElement('div');
  measureHost.className = 'preview-measure-host';
  const measurePage = document.createElement('div');
  measurePage.className = 'preview-measure-page';
  measurePage.style.width = `${metrics.pageWidth}px`;
  measurePage.style.height = `${metrics.pageHeight}px`;
  const measureContent = document.createElement('div');
  measureContent.className = 'preview-measure-content';
  measureContent.style.width = `${metrics.contentWidth}px`;
  measureContent.style.margin = metrics.isLandscapeBookWrap ? `${metrics.pageMargin}px` : '';
  measureContent.innerHTML = sourceMarkup;
  measurePage.appendChild(measureContent);
  measureHost.appendChild(measurePage);
  document.body.appendChild(measureHost);

  const availableWidth = Math.max(320, renderedPreview.clientWidth - 24);
  const scale = Math.min(1, availableWidth / metrics.pageWidth);
  const totalHeight = Math.max(measureContent.scrollHeight, metrics.contentHeight);
  const pageCount = Math.max(1, Math.ceil(totalHeight / metrics.contentHeight));

  document.body.removeChild(measureHost);

  container.innerHTML = '';
  container.classList.add('is-paginated');

  for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
    const page = document.createElement('div');
    page.className = 'preview-paper';
    page.style.width = `${metrics.pageWidth * scale}px`;
    page.style.height = `${metrics.pageHeight * scale}px`;

    const viewport = document.createElement('div');
    viewport.className = 'preview-paper-viewport';

    const content = document.createElement('div');
    content.className = 'preview-paper-content';
    content.classList.toggle('section-split-layout', hasSectionSplitLayout);
    content.style.width = `${metrics.contentWidth}px`;
    content.style.margin = metrics.isLandscapeBookWrap ? `${metrics.pageMargin}px` : '';
    content.style.transform = `translateY(-${pageIndex * metrics.contentHeight}px) scale(${scale})`;
    content.innerHTML = sourceMarkup;
    viewport.appendChild(content);
    page.appendChild(viewport);
    container.appendChild(page);
  }
}

function showToast(message, tone = 'success') {
  let toast = document.querySelector('#app-toast');

  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.setAttribute('aria-atomic', 'true');
    document.body.appendChild(toast);
  }

  toast.textContent = message;
  toast.classList.toggle('is-error', tone === 'error');
  toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  toast.setAttribute('aria-live', tone === 'error' ? 'assertive' : 'polite');
  toast.classList.add('is-visible');

  window.clearTimeout(toastTimeoutId);
  toastTimeoutId = window.setTimeout(() => {
    toast.classList.remove('is-visible');
  }, 2200);
}

async function copyPreviewToClipboard() {
  const text = preview.textContent.trim();

  if (!text) {
    showToast('Nothing to copy yet', 'error');
    return;
  }

  try {
    await navigator.clipboard.writeText(text);
    showToast('Successfully copied');
  } catch (error) {
    console.error(error);
    if (document.body.classList.contains('delivery-previewing')) {
      deliveryCode.open = true;
      preview.focus();
      window.getSelection().selectAllChildren(preview);
      showToast('Use your keyboard to copy the selected XSL.', 'error');
      return;
    }
    showToast('Copy failed', 'error');
  }
}

function downloadPreviewAsText() {
  const text = preview.textContent.trim();

  if (!text) {
    showToast('Nothing to download yet', 'error');
    return;
  }

  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');

  link.href = url;
  link.download = 'generated-xsl.txt';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showToast('Successfully downloaded');
}

function updateXslLineCount(text) {
  if (!xslLineCount) {
    return;
  }

  const normalizedText = typeof text === 'string' ? text.replace(/\r\n/g, '\n') : '';
  const lineCount = normalizedText ? normalizedText.split('\n').length : 0;
  xslLineCount.textContent = `Line count: ${lineCount}`;
}

function activateLetterPrintStyles(doc, forcePaper=false) {
  const swapMedia=text=>text.replace(/\b(print|screen)\b/gi,word=>word.toLowerCase()==='print'?'screen':'print');
  const pages=[];let printLayout=forcePaper;
  function inspect(rules,active){for(const rule of rules){
    if(rule.media){const original=rule.media.mediaText;if(/\bprint\b/i.test(original))printLayout=true;rule.media.mediaText=swapMedia(original);if(rule.cssRules)inspect(rule.cssRules,active&&doc.defaultView.matchMedia(rule.media.mediaText).matches);}
    else if(rule.type===6){if(active && (!rule.selectorText || rule.selectorText===':first'))pages.push(rule.style);printLayout=true;}
    else if(rule.cssRules)inspect(rule.cssRules,active&&(rule.type!==12 || doc.defaultView.CSS.supports(rule.conditionText)));
  }}
  for(const style of doc.querySelectorAll('style')){
    if(/\bprint\b/i.test(style.media))printLayout=true;
    if(style.media)style.media=swapMedia(style.media);
    if(style.sheet)inspect(style.sheet.cssRules,!style.media || doc.defaultView.matchMedia(style.media).matches);
  }
  function pixels(value,fallback){
    if(!value || value==='auto')return fallback;
    const ruler=doc.createElement('div');ruler.style.cssText='all:initial;position:absolute;left:-10000px;height:0;border:0;padding:0;margin:0;';ruler.style.setProperty('width',value,'important');doc.body.append(ruler);const width=ruler.getBoundingClientRect().width;ruler.remove();return Number.isFinite(width)&&width>=0?width:fallback;
  }
  const paper={printLayout,width:816,height:1056,top:38.4,right:38.4,bottom:38.4,left:38.4};
  const sizes={letter:[816,1056],legal:[816,1344],a4:[793.7,1122.52],a5:[559.37,793.7],tabloid:[1056,1632]};
  for(const style of pages){
    const size=style.getPropertyValue('size').trim().toLowerCase(),parts=size.split(/\s+/);
    const named=parts.find(part=>sizes[part]);if(named)[paper.width,paper.height]=sizes[named];
    else if(parts.length===2 && /\d/.test(parts[0])){paper.width=pixels(parts[0],paper.width);paper.height=pixels(parts[1],paper.height);}
    if(parts.includes('landscape')&&paper.width<paper.height)[paper.width,paper.height]=[paper.height,paper.width];
    if(parts.includes('portrait')&&paper.width>paper.height)[paper.width,paper.height]=[paper.height,paper.width];
    for(const side of ['top','right','bottom','left']){const margin=style.getPropertyValue('margin-'+side);if(margin)paper[side]=pixels(margin,paper[side]);}
  }
  if(!printLayout){paper.width=498;paper.height=0;paper.top=paper.right=paper.bottom=paper.left=0;}
  paper.contentWidth=Math.max(100,paper.width-paper.left-paper.right);
  paper.contentHeight=Math.max(1,paper.height-paper.top-paper.bottom);
  return paper;
}

async function renderIsolatedLetterPreview(markup,{epoch,printLayout=false}={}) {
  const doc=new DOMParser().parseFromString(markup,'text/html');
  // Imported styles stay inside this script-free document, away from editor UI.
  doc.querySelectorAll('script,iframe,object,embed,link,base,meta[http-equiv]').forEach(node=>node.remove());
  for(const element of doc.querySelectorAll('*'))for(const attribute of Array.from(element.attributes))if(/^on/i.test(attribute.name))element.removeAttribute(attribute.name);
  const policy=doc.createElement('meta');policy.httpEquiv='Content-Security-Policy';policy.content="default-src 'none'; style-src 'unsafe-inline'; img-src data: https: http:; font-src data:; form-action 'none'; base-uri 'none'";doc.head.prepend(policy);
  cleanPreviewPlaceholderLabels(doc);replacePreviewBarcodeImages(doc,{preserveLayout:true});
  const stage=document.createElement('div');stage.className='letter-document-stage';
  const paper=document.createElement('div');paper.className='letter-document-paper';
  const frame=document.createElement('iframe');frame.className='letter-document-frame';frame.title='Letter preview using XSL print styles';frame.setAttribute('sandbox','allow-same-origin');frame.setAttribute('referrerpolicy','no-referrer');frame.setAttribute('scrolling','no');
  paper.append(frame);stage.append(paper);
  renderedPreview.classList.add('is-document-preview');renderedPreview.classList.remove('is-paginated');renderedPreview.replaceChildren(stage);
  let settings,observer,scheduled=false,disposed=false;
  function size(){
    if(disposed || epoch!==letterPreviewEpoch || !frame.isConnected || !settings)return;
    const content=frame.contentDocument,body=content.body,css=content.defaultView.getComputedStyle(body);
    const bottom=Math.max(body.getBoundingClientRect().bottom,...Array.from(body.children).map(node=>node.getBoundingClientRect().bottom));
    const contentHeight=Math.max(1,Math.ceil(bottom+(parseFloat(css.marginBottom)||0)));
    const frameHeight=Math.max(settings.contentHeight,contentHeight);
    frame.style.height=frameHeight+'px';
    const height=Math.max(settings.height,settings.top+frameHeight+settings.bottom);
    paper.style.width=settings.width+'px';paper.style.height=height+'px';
    const available=Math.max(160,renderedPreview.clientWidth-34),scale=Math.min(1,available/settings.width);
    paper.style.transform='scale('+scale+')';stage.style.width=settings.width*scale+'px';stage.style.height=height*scale+'px';
    stage.dataset.pageWidth=String(settings.width);stage.dataset.pageHeight=String(settings.height);stage.dataset.contentWidth=String(settings.contentWidth);
  }
  function schedule(){if(scheduled||disposed)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;size();});}
  disposeLetterPreview=()=>{disposed=true;observer?.disconnect();window.removeEventListener('resize',schedule);};
  await new Promise((resolve,reject)=>{
    let complete=false;
    const started=Date.now();
    function ready(){
      if(complete)return;
      if(disposed || epoch!==letterPreviewEpoch || !frame.isConnected){complete=true;resolve();return;}
      const content=frame.contentDocument;
      if(!content || content.URL!=='about:srcdoc' || content.readyState==='loading'){
        if(Date.now()-started>10000){complete=true;reject(new Error('The preview document could not be loaded.'));return;}setTimeout(ready,25);return;
      }
      complete=true;settings=activateLetterPrintStyles(content,printLayout);
      renderedPreview.classList.toggle('is-print-preview',settings.printLayout);renderedPreview.classList.toggle('is-email-preview',!settings.printLayout);
      frame.style.left=settings.left+'px';frame.style.top=settings.top+'px';frame.style.width=settings.contentWidth+'px';frame.style.height=settings.contentHeight+'px';
      const htmlCss=content.defaultView.getComputedStyle(content.documentElement),bodyCss=content.defaultView.getComputedStyle(content.body);
      if(htmlCss.backgroundColor==='rgba(0, 0, 0, 0)'&&bodyCss.backgroundColor==='rgba(0, 0, 0, 0)')content.documentElement.style.backgroundColor='white';
      content.addEventListener('click',event=>{if(event.target.closest('a'))event.preventDefault();});
      for(const image of content.images){image.addEventListener('load',schedule);image.addEventListener('error',schedule);}
      content.fonts?.ready.then(schedule);size();
      observer=new ResizeObserver(schedule);observer.observe(content.body);window.addEventListener('resize',schedule);frame.dataset.previewReady='true';resolve();
    }
    frame.addEventListener('load',ready,{once:true});frame.srcdoc=doc.documentElement.outerHTML;setTimeout(ready,0);
  });
}

async function renderTransformedOutput(xslText, state) {
  const epoch=++letterPreviewEpoch;
  disposeLetterPreview?.();disposeLetterPreview=null;
  renderedPreview.innerHTML = '';
  renderedPreview.classList.remove('is-print-preview','is-document-preview');
  const isEmailPreview = getLetterModule(state.letterType)?.previewFormat === 'email';
  renderedPreview.classList.toggle('is-email-preview', isEmailPreview);
  renderedPreview.classList.remove('is-paginated');
  renderedPreview.classList.toggle(
    'section-split-layout',
    Boolean(getLetterModule(state.letterType)?.usesSplitLayout?.(state))
  );

  const documentBuilder=getLetterModule(state.letterType)?.buildPreviewDocument;
  if(documentBuilder){
    try{
      let xmlText=applyLibraryNameToPreviewXml(await getSampleXml(selectedPreviewSample,state.letterType),state);
      if(!isEmailPreview)xmlText=applyCurrentDateToPreviewXml(xmlText);
      let markup='';
      if(window.XSLTProcessor){
        try{const parser=new DOMParser(),processor=new XSLTProcessor();processor.importStylesheet(parser.parseFromString(normalizeXmlForParsing(buildPreviewSafeXsl(xslText,state)),'application/xml'));const result=processor.transformToDocument(parser.parseFromString(normalizeXmlForParsing(xmlText),'application/xml'));markup=result?.documentElement?.outerHTML || '';}catch(error){console.warn('Using the shared letter preview renderer.',error);}
      }
      if(!markup)markup=documentBuilder(xmlText,state,xslText);
      if(epoch!==letterPreviewEpoch)return;
      if(markup){await renderIsolatedLetterPreview(markup,{epoch,printLayout:!isEmailPreview || /@page\b|@media\s+[^{}]*print|media\s*=\s*["'][^"']*print/i.test(xslText)});return;}
    }catch(error){console.error(error);if(epoch===letterPreviewEpoch)renderedPreview.textContent='Preview unavailable: '+error.message;return;}
  }

  if (!window.XSLTProcessor) {
    const buildFallback = getLetterModule(state.letterType)?.buildFallbackPreview;
    if (buildFallback) {
      try {
        let xmlText = applyLibraryNameToPreviewXml(await getSampleXml(selectedPreviewSample, state.letterType), state);
        if (!isEmailPreview) xmlText = applyCurrentDateToPreviewXml(xmlText);
        const markup = buildFallback(xmlText, state, xslText);
        if (markup) {
          renderedPreview.innerHTML = markup;
          cleanPreviewPlaceholderLabels(renderedPreview);
          replacePreviewBarcodeImages(renderedPreview);
          if (!isEmailPreview) buildPaginatedPreview(renderedPreview, state);
          return;
        }
      } catch (error) {
        console.error(error);
      }
    }
    renderedPreview.textContent = 'This browser does not support in-page XSLT preview.';
    return;
  }

  try {
    let xmlText = await getSampleXml(selectedPreviewSample, state.letterType);
    xmlText = applyLibraryNameToPreviewXml(xmlText, state);
    if (!isEmailPreview) xmlText = applyCurrentDateToPreviewXml(xmlText);
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(normalizeXmlForParsing(xmlText), 'application/xml');
    const previewXslText = buildPreviewSafeXsl(xslText, state);
    const xslDoc = parser.parseFromString(normalizeXmlForParsing(previewXslText), 'application/xml');

    if (xmlDoc.querySelector('parsererror') || xslDoc.querySelector('parsererror')) {
      renderedPreview.textContent = 'The sample XML or generated XSL could not be parsed for preview.';
      return;
    }

    const processor = new XSLTProcessor();
    processor.importStylesheet(xslDoc);
    const resultDocument = processor.transformToFragment(xmlDoc, document);

    renderedPreview.appendChild(resultDocument);

    if (!renderedPreview.textContent.trim() && !renderedPreview.querySelector('*')) {
      const fallbackMarkup = getLetterModule(state.letterType)?.buildFallbackPreview?.(xmlText, state);
      if (fallbackMarkup) renderedPreview.innerHTML = fallbackMarkup;
    }

    cleanPreviewPlaceholderLabels(renderedPreview);
    replacePreviewBarcodeImages(renderedPreview);
    if (!isEmailPreview) buildPaginatedPreview(renderedPreview, state);
  } catch (error) {
    console.error(error);
    const letterModule = getLetterModule(state.letterType);
    if (letterModule?.buildFallbackPreview) {
      let xmlText = applyLibraryNameToPreviewXml(await getSampleXml(selectedPreviewSample, state.letterType), state);
      if (!isEmailPreview) xmlText = applyCurrentDateToPreviewXml(xmlText);
      const fallbackMarkup = letterModule.buildFallbackPreview(xmlText, state, xslText);
      if (fallbackMarkup) {
        renderedPreview.innerHTML = fallbackMarkup;
        cleanPreviewPlaceholderLabels(renderedPreview);
        replacePreviewBarcodeImages(renderedPreview);
        if (!isEmailPreview) buildPaginatedPreview(renderedPreview, state);
        return;
      }
    }

    renderedPreview.textContent = `${getLetterModule(form.elements.letterType.value)?.previewSamples[selectedPreviewSample]?.label || 'This'} sample preview is not available yet.`;
  }
}

// Simplified editors reuse the normal preview, clipboard and download controls.
// Moving them leaves one source of truth for the exact XSL being reviewed.
function syncDeliveryMode(enabled) {
  if (document.body.classList.contains('delivery-beginner') === enabled) return;
  if (document.body.classList.contains('delivery-previewing')) closeDeliveryPreview();
  document.body.classList.toggle('delivery-beginner', enabled);
  const actions = copyXslButton.closest('.preview-actions');
  const generated = document.querySelector('#generated-xsl-panel');
  if (enabled) {
    document.querySelector('#delivery-export-actions').append(actions);
    deliveryCode.append(preview, xslLineCount);
  } else {
    generated.querySelector('.panel-heading').append(actions);
    generated.querySelector('.scroll-note').before(preview, xslLineCount);
  }
  const copyLabel = enabled ? 'Copy XSL for Alma' : 'Copy';
  copyXslButton.querySelector('.copy-button-label').textContent = copyLabel;
  copyXslButton.setAttribute('aria-label', enabled ? copyLabel : 'Copy generated XSL');
  downloadXslButton.setAttribute('aria-label', enabled ? 'Download XSL' : 'Download generated XSL');
  copyXslButton.disabled = downloadXslButton.disabled = enabled;
}

function showDeliveryReminders() {
  const editor = letterSpecificQuestions.querySelector('[data-email-editor-step]:not([hidden]) .email-message-editor');
  const warning = document.querySelector('#delivery-warning');
  const reminders = [];
  const blanks = Array.from(editor.querySelectorAll('[data-email-address-input]')).filter(field => !field.value.trim()).length;
  if (blanks) reminders.push(blanks === 1 ? 'Add the missing email address before using this letter.' : 'Add the ' + blanks + ' missing email addresses before using this letter.');
  if (editor.textContent.includes('(Library Name)')) reminders.push('Replace “(Library Name)” with your library’s name.');
  warning.hidden = !reminders.length;
  warning.textContent = reminders.join(' ');
}

function closeDeliveryPreview() {
  deliveryPreviewVersion++;
  letterPreviewEpoch++;
  disposeLetterPreview?.();
  disposeLetterPreview = null;
  document.body.classList.remove('delivery-previewing');
  renderedPreview.replaceChildren();
  renderedPreview.setAttribute('aria-busy', 'false');
  deliveryCode.open = false;
  preview.textContent = '';
  updateXslLineCount('');
  copyXslButton.disabled = downloadXslButton.disabled = true;
}

async function renderDeliveryPreview(state) {
  const version = ++deliveryPreviewVersion;
  deliveryReturn = {focus: document.activeElement, top: window.scrollY};
  const module = getLetterModule(state.letterType);
  document.querySelector('#delivery-export-letter').textContent = module.requiresSourceUpload
    ? 'corresponding letter' : getLetterDefinition(state.letterType).almaLetter;
  showDeliveryReminders();
  document.body.classList.add('delivery-previewing');
  document.querySelector('#preview-heading').focus({preventScroll: true});
  window.scrollTo(0, 0);
  renderedPreview.setAttribute('aria-busy', 'true');
  renderedPreview.textContent = 'Preparing your preview…';
  deliveryCode.hidden = true;
  try {
    const xsl = await getTemplateText(state);
    if (version !== deliveryPreviewVersion) return;
    await renderTransformedOutput(xsl, state);
    if (version !== deliveryPreviewVersion || !renderedPreview.querySelector('.letter-document-frame[data-preview-ready="true"]')) return;
    preview.textContent = xsl;
    updateXslLineCount(xsl);
    deliveryCode.hidden = false;
    copyXslButton.disabled = downloadXslButton.disabled = false;
  } catch (error) {
    if (version !== deliveryPreviewVersion) return;
    console.error(error);
    renderedPreview.textContent = 'We could not prepare your letter. Return to editing and try again.';
  } finally {
    if (version === deliveryPreviewVersion) renderedPreview.setAttribute('aria-busy', 'false');
  }
}

async function render() {
  const state = readFormState();
  clearAllFieldErrors();

  if (!state.letterType) {
    letterPreviewEpoch++;disposeLetterPreview?.();disposeLetterPreview=null;
    preview.textContent = '';
    updateXslLineCount('');
    renderedPreview.innerHTML = '';
    renderedPreview.setAttribute('aria-busy', 'false');
    return;
  }

  const issue = getLetterModule(state.letterType)?.validateState?.(state);
  if (issue) {
    const fields = issue.fields.map(name => getLetterModule(state.letterType)?.getValidationTarget?.(name)
      || getActiveField(name, state.letterType));
    fields.forEach(field => setFieldError(field, issue.message));
    fields[0]?.focus();
    showToast(issue.message, 'error');
    return;
  }

  if (getLetterModule(state.letterType)?.beginnerMode) return renderDeliveryPreview(state);

  preview.textContent = 'Loading template preview...';
  updateXslLineCount(preview.textContent);
  renderedPreview.textContent = 'Rendering sample output...';
  renderedPreview.setAttribute('aria-busy', 'true');

  try {
    const xslText = await getTemplateText(state);
    preview.textContent = xslText;
    updateXslLineCount(xslText);
    await renderTransformedOutput(xslText, state);
  } catch (error) {
    console.error(error);
    const fallbackXsl = addEditorAttribution(assembleScaffoldXsl(state));
    preview.textContent = fallbackXsl;
    updateXslLineCount(fallbackXsl);
    await renderTransformedOutput(fallbackXsl, state);
  }
  renderedPreview.setAttribute('aria-busy', 'false');
  showToast('Successfully generated');
}

async function refreshGeneratedPreviewFromCurrentState() {
  const state = readFormState();

  if (!state.letterType || !preview.textContent.trim()) {
    return;
  }

  try {
    const xslText = await getTemplateText(state);
    preview.textContent = xslText;
    updateXslLineCount(xslText);
    renderedPreview.textContent = 'Rendering sample output...';
    renderedPreview.setAttribute('aria-busy', 'true');
    await renderTransformedOutput(xslText, state);
  } catch (error) {
    console.error(error);
    showToast('Preview refresh failed', 'error');
  } finally {
    renderedPreview.setAttribute('aria-busy', 'false');
  }
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (document.body.classList.contains('delivery-previewing')) return;
  const state = readFormState();
  const result = getLetterModule(state.letterType)?.handleFormSubmit?.(state, event);
  if (result?.issue) {
    clearAllFieldErrors();
    const fields = result.issue.fields.map(name => getActiveField(name, state.letterType));
    fields.forEach(field => setFieldError(field, result.issue.message));
    fields[0]?.focus();
    showToast(result.issue.message, 'error');
    return;
  }
  if (!result?.handled) render();
});

const deliveryCode = document.querySelector('#delivery-code');
let deliveryReturn;
let deliveryPreviewVersion = 0;
document.querySelector('#delivery-back-to-edit').addEventListener('click', () => {
  closeDeliveryPreview();
  deliveryReturn.focus?.focus({preventScroll: true});
  window.scrollTo(0, deliveryReturn.top);
});

form.addEventListener('letter-setup-changed', () => {
  preview.textContent = '';
  renderedPreview.innerHTML = '';
  updateXslLineCount('');
});

form.addEventListener('email-sources-applied', () => {
  preview.textContent = '';
  renderedPreview.innerHTML = '';
  updateXslLineCount('');
});

form.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) {
    clearFieldError(event.target);
  }

  const refreshingFields = new Set(getLetterModule(form.elements.letterType.value)?.liveFields || []);

  if (
    (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
    && refreshingFields.has(event.target.name)
  ) {
    refreshGeneratedPreviewFromCurrentState();
  }
});

form.addEventListener('change', (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) {
    clearFieldError(event.target);
  }

  if (
    event.target instanceof HTMLInputElement
    && event.target.name === 'metadataOptions'
  ) {
    refreshGeneratedPreviewFromCurrentState();
  }
});

form.elements.letterType.addEventListener('change', () => {
  resetFormForLetterChange(form.elements.letterType.value);
});

form.addEventListener('change', event => {
  if (!(event.target instanceof HTMLSelectElement)) return;
  const letterId = form.elements.letterType.value;
  const module = getLetterModule(letterId);
  if (!module || event.target.closest('[data-letter-question]')?.dataset.letterQuestion !== letterId) return;
  const name = event.target.name;
  const updatesQuestions = module.dependentFields.includes(name);
  const updatesSamples = module.sampleChangeFields.includes(name);
  if (updatesQuestions) syncQuestionsFromChange(name);
  if (updatesSamples) {
    syncSelectedPreviewSample();
    syncPreviewSampleButtons();
  }
  module.onFieldChange?.(name, {
    getValue: fieldName => getActiveFieldValue(fieldName, letterId),
    clearAdditionalPodFields,
    appendAdditionalPodEntry
  });
  if (updatesQuestions || updatesSamples || module.refreshFields.includes(name)) refreshGeneratedPreviewFromCurrentState();
});

generateAccessibilityStatementButton?.addEventListener('click', () => {
  const state = readFormState();
  const previewField = getActiveField('accessibilityStatementPreview', state.letterType);
  if (previewField) previewField.value = getLetterModule(state.letterType)?.resolveAccessibilityStatementTemplate?.(state) || '';
});

previewSampleButtons.forEach((button) => {
  button.addEventListener('click', async () => {
    selectedPreviewSample = button.dataset.previewSample || 'book';
    syncPreviewSampleButtons();
    showToast(`${getLetterModule(form.elements.letterType.value)?.previewSamples[selectedPreviewSample]?.label || 'Book'} XML Selected`);

    const state = readFormState();
    const xslText = state.letterType ? await getTemplateText(state) : '';

    if (!xslText) {
      return;
    }

    preview.textContent = xslText;
    updateXslLineCount(xslText);
    renderedPreview.textContent = 'Rendering sample output...';
    await renderTransformedOutput(xslText, state);
  });
});

metadataSelectAllButtons.forEach((button) => {
  button.addEventListener('click', () => {
    const group = button.closest('.metadata-group');

    if (!group) {
      return;
    }

    group.querySelectorAll('input[name="metadataOptions"]').forEach((input) => {
      input.checked = true;
    });

    showToast(`${button.dataset.metadataGroup || 'Metadata'} metadata selected`);
    refreshGeneratedPreviewFromCurrentState();
  });
});

copyXslButton.addEventListener('click', () => {
  copyPreviewToClipboard();
});

downloadXslButton.addEventListener('click', () => {
  downloadPreviewAsText();
});

resetButton.addEventListener('click', () => {
  letterPreviewEpoch++;disposeLetterPreview?.();disposeLetterPreview=null;
  window.requestAnimationFrame(() => {
    resetLetterFields({restoreSources: true});
    form.elements.letterType.value = '';

    clearAdditionalPodFields();
    syncLetterSpecificQuestions();
    syncSelectedPreviewSample();
    syncPreviewSampleButtons();
    preview.textContent = '';
    updateXslLineCount('');
    renderedPreview.innerHTML = '';
  });
});

const startingLetter = new URLSearchParams(window.location.search).get('letter');
if (getLetterModule(startingLetter)?.beginnerMode) form.elements.letterType.value = startingLetter;
syncLetterSpecificQuestions();
syncSelectedPreviewSample();
syncPreviewSampleButtons();
syncMetadataButtonAccessibility();
updateXslLineCount(preview.textContent);
