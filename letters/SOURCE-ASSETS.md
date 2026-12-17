# Sources copied from Resource Sharing XSL Builder

The six folders below contain 18 XSL/XML files copied unchanged from the previous tool's matching letter folders. Original filenames and all sample variations are retained. These are the previous tool's templates, including any existing customization or placeholders; they are not newly obtained Alma originals. All six letters are now available in the letter menu and use the shared rich text editor.

| Folder | XSL templates | Sample XML |
| --- | --- | --- |
| `pull-slip-letter` | `pull-slip-letter.xsl` | `sample-input.xml`, `sample-input-CSU.xml`, `sample-book-chapter.xml`, `sample-article.xml` |
| `pick-from-shelf` | `pull-slip-request-letter.xsl` | `sample-resource-sharing.xml`, `sample-hold-shelf.xml` |
| `borrowing-receive-slip` | `borrowing-receive-slip.xsl`, `borrowing-receive-book-wrap.xsl` | `sample-borrowing-receive-slip.xml` |
| `resource-sharing-return-slip-letter` | `resource-sharing-return-slip-letter.xsl` | `sample-resource-sharing-return-slip.xml` |
| `resource-sharing-shipping-slip-letter` | `resource-sharing-shipping-slip-letter.xsl` | `sample-resource-sharing-shipping-slip.xml` |
| `ful-hold-shelf-request-slip-letter` | `ful-hold-shelf-request-slip-letter.xsl` | `sample-ful-hold-shelf-request-slip.xml`, `sample-ful-hold-shelf-request-slip-no-external-id.xml` |

The current Document Delivery XSL and XML were preserved. No files in the previous tool were changed. Each copied file was checked for valid XML and verified byte-for-byte against its source.

For Ful Incoming Slip, Ful Resource Request, Resource Sharing Receive Slip, and Ful Hold Shelf Request Slip, `editor-default.xsl` supplies a ready starting copy: dates use the existing numerical format, logos use Alma's configured `cid:logo.jpg`, optional custom messages and adjacent labels are blank, and hold-shelf body width keeps the previous slip default. These changes replace only the older builder's settings markers. Copied originals and Alma label markers remain intact. Return and Shipping use their copied XSL directly. The book-wrap XSL remains available as a separate file for upload.

Ful Resource Request's starting copy also includes the previous module's `DEFAULT_PICK_FROM_SHELF_HOLD_SHELF_HTML` layout in its otherwise empty local-circulation branch, so the saved hold-shelf XML has the same starting content the older tool supplied.
