# Letter Rich Text Editor

A separate project based on the Letter Customizer, with **Document Delivery Notification Letter** configured and an **Upload XSL and XML** workspace for other letters. It has its own Git history and repository: [Resource-Sharing-Librarian/letter-rich-text-editor](https://github.com/Resource-Sharing-Librarian/letter-rich-text-editor). The original Letter Customizer project remains unchanged.

## Run locally

Use the [online editor](https://resource-sharing-librarian.github.io/letter-rich-text-editor/), or run it locally:

Run `npm start` in this folder, or run `start-editor.ps1`. Open http://localhost:8001/ . The original project's local server remains on port 8000. Set the `PORT` environment variable to use another port. No dependency installation is needed.

## Current workflow

Select a letter, answer **Do you want to use existing XSL and XML?** (No by default), and click **Submit** to open the editor. Edit the message, then **Generate XSL** for code and a preview.

Document Delivery retains its custom starting message, original Alma default XSL, anonymized XML, header/footer support, and the current editing tools. Those tools include variables, labels, editable conditions, links, Email, Logo, hosted Image, Shipping Label, Return Label, barcodes, dynamic date examples, formatting, and tables.

## Starting over with other letters

The **Upload XSL and XML** menu option lets people edit a letter before a dedicated option is configured. Choose XSL/XML files or paste both sources, then Submit. The message, variables, conditions, and preview use those sources. Files are read in the browser and kept in memory for the session. **Restore Uploaded XSL** restores the last successfully applied XSL.

All other letter folders contain only `.gitkeep`. None is registered or shown in the selector. Add each letter from its newly supplied Alma default XSL and example XML, using the shared editor and the same two setup questions. Initially use the Alma XSL as the starting message. If custom wording is supplied later, keep it in a separate XSL and retain the Alma original for **Replace With Alma Default XSL**.

See [the shared editor guide](shared/README.md) and [letter setup](letters/README.md) for the file layout. Metadata choices come from each letter's XML. Keep letter-specific behavior in its own module.

## Validate

Run `npm test`. It checks the fresh project's scope, the Document Delivery source assets and form, generated/preview XSL baselines, formatting, conditions, shared inserts, setup behavior, and independent editor state. Browser integration fixtures are at http://localhost:8001/tests/email-editor-assets.html and http://localhost:8001/tests/upload-editor.html .
