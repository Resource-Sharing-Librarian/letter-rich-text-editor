# Letter Rich Text Editor

A separate project based on the Letter Customizer, with **Analytics Letter**, **API Based Letter**, **Automatic Loans Renew Notice**, **Document Delivery Notification Letter**, and an **Upload XSL and XML** workspace. Anonymized XML samples for six other letters are retained while their authentic Alma default XSL files are gathered. It has its own Git history and repository: [Resource-Sharing-Librarian/letter-rich-text-editor](https://github.com/Resource-Sharing-Librarian/letter-rich-text-editor). The original Letter Customizer project remains unchanged.

## Run locally

Use the [online editor](https://resource-sharing-librarian.github.io/letter-rich-text-editor/), or run it locally:

Run `npm start` in this folder, or run `start-editor.ps1`. Open http://localhost:8001/ . The original project's local server remains on port 8000. Set the `PORT` environment variable to use another port. No dependency installation is needed.

## Current workflow

Choose any of the four named letters to start editing immediately. Use the letter tools to insert fields, links and simple IF conditions. **Letter options** lets you upload XSL to replace the message, upload XML to refresh sample values while keeping edits, or restore the Alma default.

Only **Document Delivery Notification Letter** requires a sign-in choice for its download link. It retains its custom starting message and separate Alma default. Choose **Preview letter** to review the result, then **Copy XSL for Alma**. **View XSL** displays the code if you want to inspect it.

Analytics, API Based, and Automatic Loans Renew Notice each start from the supplied Alma `alma-default.xsl` and anonymized `sample.xml`. The editor preserves the optional Analytics report link, the API message with its HTML, and the loan table that repeats for each renewed item. Raw supplied `.txt` files remain local and are ignored by Git.

## Starting over with other letters

Choose **Upload XSL and XML** to use the same simplified editor for another letter. Select or paste the letter template and sample data, then click **Open editor**. The files stay in your browser. You can edit simple conditions visually. Locked sections preserve more complex template logic.

Under **Letter options**, choose **Change XSL or XML** to replace either source. Changing just the XML refreshes the examples and keeps your edits. Changing the XSL replaces the message. **Restore Uploaded XSL** returns to the last template you applied.

XML samples for Ful Incoming Slip, Ful Resource Request, Resource Sharing Receive Slip, Resource Sharing Return Slip, Resource Sharing Shipping Slip, and Ful Hold Shelf Request Slip remain in their folders; see [the source inventory](letters/SOURCE-ASSETS.md). The copied builder XSL and derived `editor-default.xsl` files were removed because they were customized templates, not Alma defaults. These six options are temporarily unregistered to avoid loading missing templates. Their pending module and question files remain for setup once authentic Alma XSL is supplied. Document Delivery's existing XSL and XML are unchanged.

Remaining letter folders contain only `.gitkeep`. Use the shared editor when adding them. For newly supplied Alma defaults, initially use the Alma XSL as the starting message. If custom wording is supplied later, keep it in a separate XSL and retain the Alma original for **Replace With Alma Default XSL**.

See [the shared editor guide](shared/README.md) and [letter setup](letters/README.md) for the file layout. Metadata choices come from each letter's XML. Keep letter-specific behavior in its own module.

## Validate

Run `npm test` to check letter configuration, source assets, form behavior, generated XSL, previews, formatting, conditions, and editor state. Browser checks cover [shared assets](http://localhost:8001/tests/email-editor-assets.html), [file handling](http://localhost:8001/tests/upload-editor.html), and [editing and previewing an upload](http://localhost:8001/tests/upload-beginner.html).

For an optional end-to-end check of the published site using installed Chrome and Node 22, run `node tests/live-upload.cjs`. It uses no npm dependencies and creates a temporary browser profile. Pass a different site URL as the first argument, or set `CHROME_PATH` for a different Chrome installation.

Condition editing supports nested AND/OR/NOT groups, list membership, text matching, exact and numeric comparisons, Repeat / For Each, and custom XPath. Imported multi-mode letters retain their separate message branches. See the shared editor guide for details.

Generated XSL includes an attribution comment crediting Christopher Lee at California State University using GPT Codex, with `cwlee@calstate.edu` as the contact. This appears only in the code, not the rendered letter.
