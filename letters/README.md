# Letter setup

Document Delivery is configured. The six print letters listed in [the source inventory](SOURCE-ASSETS.md) retain their XML and pending setup files, but are not registered until authentic Alma defaults are supplied. Their former builder XSL and derived starting templates were removed. `upload-xsl-xml` is a generic upload workspace; it requires both user-supplied sources and has no letter-specific default content. Other folders are empty placeholders for future letters. All configured letters use the shared rich text editor.

To add a letter:

1. Add the supplied Alma default XSL and anonymized example XML to its folder.
2. Add `questions.html` with `<template data-letter-questions><div data-email-editor></div></template>` and `<template data-letter-preview-samples></template>`.
3. Register a module created with `window.EmailEditor.create({letterId, defaultTemplateFile})`, its definition, and its preview sample, or use `EmailEditor.registerSavedLetter` for a print letter. Follow [the shared editor guide](../shared/README.md).
4. Add its ID to `registry.js` and its option to `index.html`.
5. Add its form/output baselines and run `npm test`. Update the scope assertion in `tests/validate.js` when enabling additional letters.

Document Delivery opens its editor immediately and offers Upload XSL / Upload XML beside its Alma-default action. The Upload XSL and XML workspace is the first menu choice and requires both sources before Submit opens the editor. Do not restore the old print-specific question sets. Each letter starts with its supplied Alma default; custom starting wording can be added separately later.
