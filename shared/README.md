# Reusable email editor

`email-editor.html` owns the common toolbar, insert sections, rich text pane, header/footer placeholders, color palettes, and table controls. `email-editor.js` creates an independent editor, selection history, validation target, and safe XSL message compiler for each letter. Shared styles are in `styles.css`.

The message compiler inserts metadata and patron names as direct `xsl:value-of` instructions. It chooses a configured XML location by the field's presence in the supplied XML, never by whether its value is blank. Variables do not add blank-value checks, fallback branches, helper variables, or conditional spacing. Paragraphs and formatting remain as authored. Add an explicit condition in the editor to hide a field and its surrounding content. Original source fragments retain their XSL logic.

Ordinary wording and Alma label markers compile as literal text. `xsl:text` is reserved for intentionally whitespace-only text where XSLT would otherwise discard it. Generated XPath attributes use plain apostrophes within double quotes. Imported HTML elements retain their original attributes, untouched subtrees, and layout styles; inherited editor styles and single paragraph editing hosts are not duplicated in the export. Intentional new paragraphs and formatting still compile normally.

Unchanged imported messages preserve the original stylesheet and its formatting, including after restoring the Alma default or syncing the editor without edits. The shared output layer adds only the editor attribution comment described below. `getUnchangedTemplate` bypasses rebuilding, setup substitutions, and formatting in this case. Actual edits use `EmailEditor.cleanNamespaces` to remove redundant inherited namespace declarations, followed by `formatXsl` for readable two-space indentation. Displayed, copied, and downloaded code use the same output. Literal mixed text, `xsl:text`, CDATA, and `xml:space="preserve"` regions remain intact.

Imported HTML message fields (`xsl:value-of` with `disable-output-escaping="yes"`), including API Based Letter's Message, display a larger Message from XML card with sanitized sample content. The card remains an atomic source bubble: guidance and sample text never replace the dynamic XSL in exports. Delete the card to write a replacement message.

Document Delivery offers separate Local/LDAP, SAML, and CAS download link inserts. Each uses its own XML URL, and its display text stays editable. `legacyLinkTokens` keeps older saved generic download-link inserts readable without showing the old button.

Document Delivery uses this component now. Its link inserts, XML mappings, and XSL replacements stay in its own folder. General email letters do not inherit those settings or the download insert.

Its starting `document-delivery-notification-letter.xsl` is the user-authored message supplied on December 11, 2026: separate patron names, three conditional metadata lines, all three editable login links, the campus-selection note, availability/accessibility text, and editable Email placeholders. The separate `alma-default.xsl` remains the original Alma version used by the replacement button. Imported generated name/link inserts retain their familiar editor bubbles; normalized blank-field conditions remain editable.

## Adding another email letter

All future letters use this editor and the same two starting questions: the global **Letter to Customize** selector and **Do you want to use existing XSL and XML?** No is selected by default. Users click **Submit** before the editor appears, then **Generate XSL** after editing. The shared component owns this workflow; do not copy Document Delivery's setup logic or add its old login/email questions.

Keep each letter's supplied Alma default XSL and example XML in its own folder. Initially use the Alma XSL as both the starting message and the replacement-button source. Add its ID and selector entry as usual. Its `questions.html` needs only:

```html
<template data-letter-questions>
  <div data-email-editor></div>
</template>
<template data-letter-preview-samples></template>
```

Create the component in that letter's module (the shared script loads first):

```js
const editor = window.EmailEditor.create({
  letterId: 'your-email-letter',
  defaultTemplateFile: './letters/your-email-letter/alma-default.xsl'
});
window.letterModules['your-email-letter'] = {
  ...editor,
  get defaultEmailBody() { return editor.defaultEmailBody; },
  definition: { /* register this letter and the same templateFile as above */ },
  previewSamples: { /* register this letter's supplied XML */ }
};
```

The shared defaults supply email preview format, message state, validation, source questions, and the submit gate. Bootstrap loads the definition's XSL and first sample XML before mounting the editor. Omit `defaultEmailBody` to import the actual XSL message. Metadata choices come from that letter's XML; an optional curated list can vary by letter.

Saved print letters can call `EmailEditor.registerSavedLetter({id,name,code,template,samples})`. Each sample is `[uniqueKey,label,filename]`; filenames resolve within that letter's folder. This shared registration supplies the editor, setup gate, print preview, and safe stand-ins for Alma includes. Its small per-letter module and `questions.html` list only that letter's assets and sample buttons. `tests/saved-letters.html` exercises all six saved print letters and their XML sample variations.

Set `previewFormat:'email'` on that registration for email notifications. Analytics, API Based, and Automatic Loans Renew Notice use this option and their supplied Alma originals directly. Shared preview includes provide salutation, recipient, and main-table-style stand-ins; these are never added to exported XSL. The preview supports safe `xsl:element` HTML and `xsl:value-of disable-output-escaping="yes"` message content, retaining table fragments and safe links while excluding scripts, event handlers, and unsafe URLs. The original XSL instructions remain intact in exports.

When the user supplies custom wording later, save it separately and point `defaultTemplateFile` and the definition's `templateFile` at that custom XSL. Set `almaDefaultTemplateFile` to the retained original Alma file. **Replace With Alma Default XSL** will still restore Alma's version. Without a separate Alma file configured, that button restores the starting XSL. Document Delivery already uses separate custom and Alma sources.

`composeQuestions` fills the placeholder during bootstrap, builds that letter's insert buttons from its XML leaf fields, including blank fields, and namespaces accessibility IDs. Each editor finds only its own letter's pane. The Email insert stores its typed address in the message token; metadata and miscellaneous inserts use the configured XML paths. Direct variable output and safe styles remain shared.

Optional `linkTokens` and `renderLinkToken(token, state)` enable letter-specific links. The renderer returns `{ markup, condition, dynamic }`, using escaped XSL text and safe URLs. Omit both for a regular notification. No login method is required by the shared component.

For the preview, pass the letter's `previewIncludeTemplates` if using the shared fallback renderer, and preserve the module's corresponding `buildPreviewSafeXsl` hook. `defaultTemplateFile` lets header/footer placeholders reflect calls in that letter's original XSL.

Run `npm test` after adding a letter. Tests read the composed form, so save its composed form signature. Preserve all other letters' output baselines when adding or changing one letter.

## Defaults and available fields

If `defaultEmailBody` is omitted, `prepareEditorAssets` imports the message from the selected letter's original XSL. Literal paragraphs and tables become editable content. Conditions and loops become editable message sections with protected rules; Alma labels remain green bubbles. Other XSL instructions remain protected template blocks and compile back to the original source; sample values are never substituted into the exported XSL. Conditions, variables, and loops are preserved. Dynamic links and attribute templates remain protected too.

The sample XML determines the available metadata by default. A search box filters by field name or full XML path. Hovering an insert shows its path to distinguish similarly named fields. Blank fields remain available for other real requests. An explicit `metadataTokens` map can curate the buttons and provide alternate labels or fallback paths for a particular letter. `miscTokens` can supply greeting inserts. An explicit `defaultEmailBody` can supply an approved custom message. Document Delivery uses the base XSL file directly.

The preview receives the actual generated XSL and selected sample XML. The browser fallback evaluates common conditions, loops, variables, and named templates; unsupported instructions or missing includes produce an explicit preview notice while the original logic stays in the generated XSL. Shared header/footer previews are placeholders for Alma's included library templates, not imported institutional branding.

Open `tests/email-editor-assets.html` through the local server to run browser integration checks for two independent letters, source import, metadata discovery, blank values, preservation of template logic, and preview evaluation. `npm test` also checks the original letters' generated outputs.

## Existing sources for a session

Every email form composed by this component includes **Do you want to use existing XSL and XML?** with No selected initially. Yes reveals separate optional XSL and XML text areas. **Apply sources** validates the pair before activation; a blank area uses that letter's original default for that document. XML-only changes retain message edits and rebuild metadata choices. Applying XSL imports its body into the editor. The generated XSL and preview read the active sources from that letter's component, without altering default files or shared caches.

Overrides live only in memory for the browser session. Switching letters keeps each letter's active source pair separate. Choosing No restores that letter's defaults. The main Reset button clears overrides and pasted text for all letters. Invalid XML or XSL leaves the previously applied pair intact. This question is part of the common form for future email letters; no duplication in each letter is needed.

## Searchable variables

**Insert Variables** contains a search field, a visible list of XML fields, and **Insert selected variable**. There are no recommended insert buttons. Each result shows an orange field-name bubble, **Example:** with its current XML value (or `(empty)`), and its XML path. Typing filters by field name or XML path, including blank XML fields. Enter in search focuses the matching list without submitting the letter. Choose a field and click the insert button, or press Enter in the list. Arrow keys, Home, and End navigate the results. Replacement XML rebuilds the list from that XML.

## Alma label bubbles

Alma markers such as `@@title@@` and `@@your_request@@` appear in the editing pane as green **Title Label** and **Your Request Label** bubbles. Each word is capitalized and underscores become spaces. Literal text and punctuation around a marker remain editable. This works when importing XSL, pasting text, or typing a completed marker; labels inside protected template sections are shown within that section. The label wording is maintained in Alma's label table. Export preserves the exact original `@@key@@` marker and does not include the green styling or display caption.

## Value-only metadata

Metadata buttons and bubbles show the field name, such as **Title**. Compiling a metadata insert emits only the XML value, without automatic blank-field guards or fallback branches. It adds no caption or colon. Authors can add ordinary text or a separate Alma label bubble (for example `@@title@@`) wherever a label is needed. This applies to the searchable variable list, including replacement XML.

## Document Delivery editing

Document Delivery uses `toolbarSourceUploads:true`: there is no source-choice question and the editor opens immediately when the letter is selected. **Upload XSL** and **Upload XML** bubbles appear beside **Replace With Alma Default XSL**. Each file applies after it is read and validated. Uploading XSL replaces the message; uploading XML preserves the edited message and refreshes variables/examples. Invalid files leave the previous sources and message intact. The original Alma default remains separate from uploaded sources. **Generate XSL** produces the code and preview. There are no login-method, download-caption, or department-email setup questions; those values are edited directly in their bubbles.

Lightly shaded editable sections use descriptive captions beginning with **Condition:**. Each section separates a protected heading and plain-language explanation from its editable message. **Condition details** discloses the original rule. Nested choices show their separate options; repeated sections show one editable template for all matching items. Orange metadata bubbles show sample values on hover. The clean preview evaluates the original rules and omits all editor headings and controls. Document Delivery provides names such as **Condition: Terms of Use**, **Condition: Borrowing Terms**, **Condition: Maximum Views**, and method-specific download links. Other letters can supply `describeSource(node)` to name their own sections; the shared editor derives a fallback from a section's Alma label or XML field. These captions are editor-only and never replace the source XSL.


Condition bubbles in the shared editor offer **is not empty**, **is empty**, **equals**, **does not equal**, **contains**, **is greater than**, and **is less than**. Empty includes missing and whitespace-only values; text comparisons are case sensitive, and greater/less compare numbers. Only known fields and rule types compile. Comparison text is encoded as an XPath literal, including strings with both quote types. Custom sections participate in undo/redo and compile to XSL conditions; their headings stay out of the email.

Common conditions inserted by the user show **IF [Variable] is [Rule]**, using editable bubbles. Click the orange variable or gray rule bubble to choose a different field or rule; comparison rules also show a blue editable value bubble. Changes preserve the message and participate in undo/redo. Incomplete values prevent generation with a clear error. Imported simple field comparisons use the same bubble controls; their original XSL stays intact until a bubble is changed. Compound imported rules display editable clauses with AND/OR connectors and visible nesting. Choice branches retain first-match behavior; their IF bubbles edit the branch test while preserving xsl:when. Repeated content uses an editable FOR EACH field bubble. Presence tests distinguish an existing XML node from a nonempty value, and numeric source comparisons remain numeric. Other XPath expressions appear in an editable XPath condition field. Original rules remain unchanged until edited.

The Insert condition panel provides **Insert IF condition** and **Insert Choose / Otherwise** buttons. A choice inserts a blank editable IF rule and message plus an OTHERWISE fallback. **Add IF branch** adds further choices before the fallback. The first matching IF wins; OTHERWISE appears only if no IF matches. Export preserves `xsl:choose`, `xsl:when`, and `xsl:otherwise`.

The sidebar provides **Insert IF condition**, **Insert Choose / Otherwise**, **Insert Repeat / For Each**, and **Insert XPath condition**. Rules and repeats start blank and are configured in the editor. Draft conditions survive editing and undo/redo; generation requires each variable, rule, comparison, repeat selection, or XPath expression to be completed.

**Clear message** in the formatting toolbar removes the entire editable body, including imported layout tables, metadata, labels, conditions, and choices. The header, footer, and setup answers are preserved. The empty document stays editable; Undo restores the whole previous message in one step, and Redo clears it again.

Condition variable bubbles group the letter’s recommended metadata under **Frequently Used**, in the letter’s configured order. **All Variables** lists the remaining fields alphabetically. Field keys appear only once, and grouping does not change their paths or saved selection.

Each conditional section has a visible **Remove condition**, **Remove choice**, **Remove IF branch**, **Remove OTHERWISE**, or **Remove repeat** action. Removal deletes that section and its message, leaving surrounding content and the header/footer intact. Undo restores the whole removed section. Removing OTHERWISE makes Add OTHERWISE available again. A choice with no remaining IF branches must receive another IF branch or be removed before generation.

Download link bubbles contain a green editable display-text bubble. Email bubbles contain a green editable email-address field. Imported dynamic links retain their original href instructions. Their original Alma label or dynamic caption is preserved until the display text is edited; edits compile as escaped literal XSL text. Inserted download/email tokens support the same text override. Undo/redo includes link caption edits.

Conditional cards, rule/value bubbles, connectors, and insert controls use a blue theme; metadata and link colors retain their own meaning. Header and footer bubbles each have a remove button. Region omissions are stored alongside the body tree, affect generated XSL and previews, and participate in Undo/Redo. Clear message preserves region choices; Reset or new default XSL restores original regions.

**Clear** and **Replace With Alma Default XSL** share a second row below the formatting controls and stay with the sticky toolbar. The replacement restores the letter’s original Alma message and template regions while preserving setup answers and the current XML sample. It can be undone/redone together with the previous source fragments and source form values. Letters can configure `almaDefaultTemplateFile` separately from the library starting message. Document Delivery uses `alma-default.xsl`, a byte-for-byte copy of the Alma XSL supplied on December 10, 2026.

Bubbles and conditional sections can be selected and removed with Backspace/Delete. Clicking a bubble selects it; clicking a conditional heading selects the section. Tab can focus either. Backspace/Delete beside a bubble or section removes it as one item, and text selections can include bubbles. Header/footer bubbles are selectable and deletable too; Backspace at the start of the message removes its header, and Delete at the end removes its footer. Input fields retain ordinary character deletion. All removals participate in Undo/Redo and update exported XSL.

The shared **Insert links → Link** button inserts a blue Link bubble with separate editable URL and display-text fields. Both values stay with the message and its undo history. It exports a plain HTML anchor with escaped values; an empty display text uses the URL. Only HTTP, HTTPS, and email URLs become clickable. An empty or unsupported URL leaves plain text.

**Insert barcodes** is shared by every email editor. Item Barcode inserts `cid:item_id_barcode.png`, External ID inserts `cid:group_qualifier.png`, and Internal ID inserts `cid:resource_sharing_request_id.png`. Each is a selectable, deletable bubble that exports a plain image at the cursor; existing paragraph/table structure supplies the layout. Alma supplies the actual CID image, while the local preview uses sample barcode images.

**Insert misc. → Logo** inserts a deletable Logo bubble. It exports `<img src="cid:logo.jpg" alt="logo"/>`, matching the other letters and using the logo configured in Alma. The local preview uses the existing sample-logo replacement.

**Insert misc. → Image** inserts a deletable Image bubble with an editable hosted-image URL. Paste an HTTP or HTTPS address; the generated image uses that URL and scales down to the message width. The address is stored with the message and participates in undo/redo.

**Insert misc. → Shipping Label / Return Label** inserts a deletable label bubble. Shipping Label returns to the owning library and ships to the borrowing partner; Return Label reverses those addresses, matching the existing slip letters. Address blocks support owning-library details, library/organization addresses, borrowing-library addresses, partner addresses, and partner shipping details. They omit empty address lines and export a bordered table without requiring helper templates from another letter.

**Insert dates** offers today’s date in the same four formats as the print-letter date questions: numeric USA, numeric European, readable USA, and readable European. Button and bubble examples use today’s date in the browser’s local time zone and refresh when the window or tab becomes active again. Inserts read `notification_data/general_data/current_date` when Alma generates the letter; they never freeze the authoring date into the XSL. The sample XML determines the local preview date. Readable formats use English month names.

The **Upload XSL and XML** workspace sets `requireUploadedSources:true`. Its source form has local file pickers and required paste boxes, omits the Yes/No question, and opens only after both sources validate. The XML rebuilds available fields independently of other letters. Its empty bootstrap assets are not user defaults. The toolbar restores the last successfully applied uploaded XSL; Reset clears the session and file choices. Other letters retain the usual No-by-default source question.

Letters can opt into immediate editing and toolbar file uploads with `toolbarSourceUploads:true`. The generic upload workspace continues to require both sources and an initial Submit.

## Extended condition support

Condition rules include contains/does not contain, starts/ends with and their negations, greater/less than or equal, exact equality, boolean evaluation, and **is one of / is not one of**. Separate membership values with `|`; commas remain part of a value. Exact comparisons preserve whitespace and distinguish a missing XML node from an existing empty node. Normal empty/not-empty rules trim whitespace. NOT wraps the original expression rather than changing its missing-node behavior. For XML text such as `true` or `false`, use equality; boolean evaluation follows XPath's boolean rules.

Use **Add AND rule**, **Add OR rule**, and **Toggle NOT** to combine conditions. Individual rules also provide AND, OR, NOT, and Remove rule controls for nested groups. **Remove NOT** unwraps a negated group. Conditions can be assembled from scratch and within Choose branches. Repeat / For Each includes XML containers as well as leaf values. Custom XPath conditions accept validated XPath 1.0 expressions; any referenced XSL variable must already be defined in the surrounding template.

Import recognizes negated tests, normalized comparisons, text functions, numeric comparisons, boolean XSL variables, and compound logic. Conditions outside the basic bubble forms use the XPath editor. Named helper templates and variables remain in the XSL; their calls/definitions appear as Template or Variable blocks rather than being mislabeled as conditions. Common bold, italic, font, and centered HTML remains editable text. Letters with multiple message modes show the root Choose and both HTML branches, and unchanged sources still export as supplied. Clearing a multi-mode letter creates one fresh message while retaining its shared header/footer.

The fallback preview preserves boolean, numeric, and node-set variable/parameter types, including relative node references, so false routing flags do not become truthy strings. `tests/conditions.js` holds portable compilation cases. To run the full import/builder browser checks against a supplied XSL without copying that file into the project, use `node tests/live-upload.cjs http://localhost:8001/ "path-to-source.xsl" conditions-browser.js`.

## Creating conditions from scratch

For a new condition, use the variable/rule bubbles or **Insert complex condition**. Complex conditions compare two editable values. Each value can be a Variable, Text, Number, Trim spaces, Join text, Text before/after, Text length, Number of items, Number value, or Text value. Functions contain their own nested value bubbles. Join text supports adding and removing text parts, and literal list values can be pasted and edited directly. Combine these comparisons with existing AND, OR, and NOT controls and Choose / Otherwise branches.

Every IF branch also has **Use value bubbles** and **Use XPath**, preserving its message while changing the rule controls. Individual rules inside groups have **Value bubbles**, and whole groups have AND/OR/NOT controls, so a fresh group can contain several complex comparisons. Imported compound boolean variables such as courier-routing flags expand into their editable rule groups, and literal list definitions become editable text values. The original source remains unchanged until edited. Unsupported expressions keep their original XPath rather than being silently converted. XPath remains available for advanced expressions outside the supported bubble functions.

Variable value bubbles and **Repeat / For Each** have a **starting point** dropdown: Whole XML document, or a current XML container item. Choose a container and a field inside it to generate a relative reference without typing a path. For example, repeat Physical item display for printing, then repeat Shelving location String with that physical item as the starting point. Selecting a field outside the chosen container is rejected. Custom XPath remains an optional advanced repeat mode.

**Define helper value** inserts a named helper section. **Value bubbles / XML items** defines a scalar or node-set from the same visual value controls. Its name and, for XML collections, its child fields become available in condition and insert-variable dropdowns. **Conditional content below** defines a value using editable text, variables, IF, and Choose/Otherwise sections in its message area; this supports conditional header-image values. Define helpers before the rules that use them, in the same scope. Names must start with a letter or underscore and contain only letters, digits, underscores, hyphens, or periods. Duplicate names in one section are rejected. Helpers participate in Clear, deletion, Undo/Redo, and source changes; removing one also removes its field choices.

The scratch-creation browser check starts with a blank message, recreates every IF, WHEN, and FOR EACH expression from the supplied XSL through the UI, checks that each expression exports unchanged, and tests nested relative repeats and invalid input. Run `node tests/live-upload.cjs http://127.0.0.1:8001/ "path-to-source.xsl" conditions-from-scratch-browser.js`. The supplied source stays outside the repository. These checks preserve rule expressions; they do not recreate the supplied stylesheet's helper template or variable definitions.

Run `node tests/live-upload.cjs http://127.0.0.1:8001/ "path-to-source.xsl" complex-condition-browser.js` to check expanded courier-routing rules and build a nested list-membership condition using only bubble controls. The comparison matrix also edits the imported complex bubbles before comparing the resulting XSL against the original using the independent XSLT engine.

The stricter `bubble-only-source-audit-browser.js` starts with a blank XSL and rich sample XML, defines required helpers through the UI, and rebuilds each supplied rule using only bubble controls (including relative fields/repeats and nested complex groups). It never fills XPath inputs. First collect cases with `conditions-matrix-browser.js` and `LETTER_EDITOR_CHECK_OUTPUT` set to a temporary JSON path. Set `LETTER_EDITOR_CHECK_INPUT` to that JSON path, set `LETTER_EDITOR_CHECK_OUTPUT` to a different path, and run the bubble-only audit through `live-upload.cjs`. Then pass its output to `tests/compare-condition-matrix.ps1 -InputPath ...` for independent XSLT comparisons. The comparison retains the original helper-template structure; newly created helper definitions and their lifecycle, conditional values, and repeated-item behavior are tested directly by `helper-controls-browser.js`.

## Calculated values, images, and reusable blocks

**Insert calculated value** uses the same value bubbles outside a condition. **Part of text** accepts a source value, a one-based start, and an optional length, covering shortened titles and authors. **Current item number** and **Total items in repeat** represent the active repeat's position and size. **True/false rules** embeds a visual condition tree as a boolean value, including in helper definitions.

**Insert dynamic image / barcode** builds the image source from value bubbles: plain hosted URLs, Alma CID filenames, helper values, or joined text such as `cid:Barcode` + Current item number + `.png`. Alternative text can be plain text or another value-bubble expression; width and height are optional. Imported static and dynamic images preserve their original attributes and show these controls. Preview URLs still pass through the existing image safety filter.

**Define reusable block** creates a named content section with editable parameters, optional defaults, and an optional sample XML field for exposing a node-set parameter's child fields. Use the regular rich text editor, conditions, helpers, tables, and calculated values inside the section. **Insert reusable block** selects a definition and supplies parameter values with bubbles; omitting a value uses the definition's default. **Edit block definition** opens an imported definition in the editor. Definitions compile as named XSL templates at stylesheet level, once per name, and appear in the rendered letter only where called. Existing source definitions are replaced by name only when an edited definition is present. **Insert blank line** supplies a simple spacer without needing a template.

The importer recognizes these constructs in the supplied customized pull-slip XSL, preserving original markup until changed. Unsupported XSL remains preserved rather than being discarded. Named block definitions remain available in the session after Clear, just as the underlying uploaded stylesheet's templates do; new definitions can be recreated or restored with Undo. `custom-source-tools-browser.js` checks for visible preserved-code placeholders, imports/edits named definitions, and creates calculated values, parameterized blocks, numbered images, and boolean helpers from a blank stylesheet without entering XPath. Run it with `tests/live-upload.cjs` and the source XSL path; setting `LETTER_EDITOR_CHECK_INPUT` to a collected condition matrix also supplies its richer XML cases.

## Generated XSL attribution

Every generated stylesheet includes this comment near the top, after any XML declaration:

```xml
<!--
This Alma Letter XSL was edited using the Alma Letter Rich Text Editor developed by Christopher Lee at California State University using GPT Codex. To contact Chris, please email him at cwlee@calstate.edu.
-->
```

The same code is displayed, copied, and downloaded. The comment stays out of rendered letters. Already credited uploads are recognized, including comments reformatted across lines, so repeated exports do not duplicate it. Stored default XSL and uploaded source files are not modified on disk.


### Letter preview layout

The app renders the transformed letter in an isolated, script-free iframe. It retains the letter's embedded CSS, fonts, table attributes, and image sizing, and activates print media rules for the on-screen preview. The paper frame reads the active @page size and margins; letters without print rules use the email preview width. Letter CSS cannot change the editor interface. CID images and shared Alma include templates still use preview stand-ins because those resources are supplied by Alma. Long content is displayed continuously; printer pagination, printer scaling, and multi-page margin variants are not simulated.

The local print-layout regression harness is tests/print-preview-server.cjs, with native XSLT reference JSON, XML case JSON, source XSL, and an output report path as its four arguments. It serves tests/print-preview-fixture.html at http://127.0.0.1:8002/. Reference files stay outside the repository. The browser page compares rendered geometry and formatting using identical image stand-ins.
