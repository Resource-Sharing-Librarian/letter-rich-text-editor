# Saved-letter layout comparison

This check compares the six saved print letters against independent Windows native XSLT renders of their configured starting XSL, using all registered XML samples. The configured starting files retain the previously copied source files separately; see `letters/SOURCE-ASSETS.md` for the resolved older-builder settings and restored local-circulation branch.

The six print letters currently await authentic Alma XSL. Their customized builder templates and derived defaults have been removed, while their XML samples remain. Reconfigure these letters with the actual Alma defaults before running this comparison again. Earlier comparison results applied to the removed customized starting templates, not to authentic Alma defaults.

From the project directory in PowerShell:

```powershell
node tests/prepare-saved-layout.cjs
./tests/prepare-saved-layout.ps1 -InputPath "$env:TEMP\saved-letter-layout-input.json" -OutputPath "$env:TEMP\saved-letter-layout-native.json"
node tests/saved-layout-reference.cjs "$env:TEMP\saved-letter-layout-native.json"
```

Open `http://127.0.0.1:8003/tests/saved-layout-comparison.html`. An optional `?letter=pull-slip-letter` limits the run to one letter. The native-reference viewer is at `/`.

The comparison checks rendered element counts and text, positions and dimensions (0.3 px tolerance), fonts, line spacing, alignment, foreground/background colors, padding, margins, borders, table spacing, and sizing rules. It retains the preview's existing barcode/logo stand-ins on both sides. Reference XML dates are synchronized with the preview; pass `-PreviewDate MM/dd/yyyy` when a specific browser date is needed.

The test uses local editor assets. Compare these assets with the published deployment before using its outcome to assess that deployment. Shared Alma includes are represented by the same stand-ins in both transforms; actual institutional branding, CID image content, printer scaling, and page-break pagination are outside this comparison.

Headings are deliberately checked: omitting an `h1` in the fallback preview removes patron names and shifts the subsequent tables even when the exported XSL remains correct.
