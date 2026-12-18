# Letter Rich Text Editor

A separate project based on the Letter Customizer, with **Analytics Letter**, **API Based Letter**, **Automatic Loans Renew Notice**, **Document Delivery Notification Letter**, and an **Upload XSL and XML** workspace. Anonymized XML samples for six other letters are retained while their authentic Alma default XSL files are gathered. It has its own Git history and repository: [Resource-Sharing-Librarian/letter-rich-text-editor](https://github.com/Resource-Sharing-Librarian/letter-rich-text-editor). The original Letter Customizer project remains unchanged.

## Run locally

Use the [online editor](https://resource-sharing-librarian.github.io/letter-rich-text-editor/), or run it locally:

Run `npm start` in this folder, or run `start-editor.ps1`. Open http://localhost:8001/ . The original project's local server remains on port 8000. Set the `PORT` environment variable to use another port. No dependency installation is needed.

## Current workflow

The first letter choice is **Upload XSL and XML**: supply both sources and click **Submit** to open the editor. Choosing **Document Delivery Notification Letter** opens its editor immediately. Its **Upload XSL** and **Upload XML** bubbles sit beside **Replace With Alma Default XSL**. XSL uploads load a replacement message; XML uploads refresh variables and sample values while preserving message edits. Use **Generate XSL** for code and a preview.

Document Delivery retains its custom starting message, original Alma default XSL, anonymized XML, header/footer support, and the current editing tools. Those tools include variables, labels, editable conditions, links, Email, Logo, hosted Image, Shipping Label, Return Label, barcodes, dynamic date examples, formatting, and tables.

Analytics, API Based, and Automatic Loans Renew Notice each start from the supplied, unchanged Alma XSL in their `alma-default.xsl`, with an anonymized `sample.xml` preserving the uploaded XML's element structure. Their two setup questions use the shared editor: select the letter, choose whether to provide existing XSL/XML (No initially), then Submit to edit and Generate XSL to preview. Raw supplied `.txt` files remain local and are ignored by Git. Analytics supports its optional deep link, API Based supports HTML stored in its message field, and Automatic Loans Renew Notice repeats its loan table rows from the XML.

## Starting over with other letters

The **Upload XSL and XML** menu option lets people edit a letter before a dedicated option is configured. Choose XSL/XML files or paste both sources, then Submit. The message, variables, conditions, and preview use those sources. Files are read in the browser and kept in memory for the session. **Restore Uploaded XSL** restores the last successfully applied XSL.

XML samples for Ful Incoming Slip, Ful Resource Request, Resource Sharing Receive Slip, Resource Sharing Return Slip, Resource Sharing Shipping Slip, and Ful Hold Shelf Request Slip remain in their folders; see [the source inventory](letters/SOURCE-ASSETS.md). The copied builder XSL and derived `editor-default.xsl` files were removed because they were customized templates, not Alma defaults. These six options are temporarily unregistered to avoid loading missing templates. Their pending module and question files remain for setup once authentic Alma XSL is supplied. Document Delivery's existing XSL and XML are unchanged.

Remaining letter folders contain only `.gitkeep`. Use the shared editor when adding them. For newly supplied Alma defaults, initially use the Alma XSL as the starting message. If custom wording is supplied later, keep it in a separate XSL and retain the Alma original for **Replace With Alma Default XSL**.

See [the shared editor guide](shared/README.md) and [letter setup](letters/README.md) for the file layout. Metadata choices come from each letter's XML. Keep letter-specific behavior in its own module.

## Validate

Run `npm test`. It checks the fresh project's scope, the Document Delivery source assets and form, generated/preview XSL baselines, formatting, conditions, shared inserts, setup behavior, and independent editor state. Browser integration fixtures are at http://localhost:8001/tests/email-editor-assets.html and http://localhost:8001/tests/upload-editor.html .

For an optional end-to-end check of the published site using installed Chrome and Node 22, run `node tests/live-upload.cjs`. It uses no npm dependencies and creates a temporary browser profile. Pass a different site URL as the first argument, or set `CHROME_PATH` for a different Chrome installation.

Condition editing supports nested AND/OR/NOT groups, list membership, text matching, exact and numeric comparisons, Repeat / For Each, and custom XPath. Imported multi-mode letters retain their separate message branches. See the shared editor guide for details.

Generated XSL includes an attribution comment crediting Christopher Lee at California State University using GPT Codex, with `cwlee@calstate.edu` as the contact. This appears only in the code, not the rendered letter.
