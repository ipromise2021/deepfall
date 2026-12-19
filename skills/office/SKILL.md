---
name: office
description: Create, read, edit, and validate Word, PowerPoint, and Excel files; render Office files and PDFs; convert or recalculate. Load first to enable document_render, document_convert, document_recalculate.
---

# Office tasks

`document_render`, `document_convert`, and `document_recalculate` become available on the next step; if one is missing later, load `office` again. Bundled Python includes `pypdf` for existing PDFs.

- python-docx, python-pptx, and openpyxl cannot open legacy `.doc`, `.ppt`, or `.xls` files; convert them with `document_convert` first.
- Word: change text inside runs; assigning `paragraph.text` drops the paragraph's run formatting. Chinese, Japanese, and Korean text needs a `w:eastAsia` font in addition to `run.font.name`.
- PowerPoint: python-pptx cannot measure whether text fits its box; render changed slides to check overflow and overlap.
- Excel: openpyxl writes formulas without calculated values; use `document_recalculate` when results must show. Writing a pandas DataFrame over an existing workbook drops its other sheets, formulas, and formatting.
- Deliver once: when you create or rewrite a document, deck, or workbook with a script, render it with `document_render`, fix layout and overlapping text in the file, and save the final version first; then open it once with `dfOpen("App", "/absolute/path")`. Do not keep checking it in the app and overwriting the file from the command line; `dfOpen` on a file the app already shows reloads it from disk.

Keep the original file unless the user asks to replace it.
