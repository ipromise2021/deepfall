---
name: office
description: Create, read, edit, and validate Word, PowerPoint, and Excel files; render Office files and PDFs; convert or recalculate. Load first to enable document_render, document_convert, document_recalculate.
---

# Office tasks

`document_render`, `document_convert`, and `document_recalculate` become available on the next step; if one is missing later, load `office` again. With the office extension installed (`$DSH_OFFICE_PYTHON` run with `PYTHONPATH="$DSH_OFFICE_LIB"`), `pypdf` is there for existing PDFs and `reportlab` for new ones; without it, do not count on either.

- python-docx, python-pptx, and openpyxl cannot open legacy `.doc`, `.ppt`, or `.xls` files; convert them with `document_convert` first.
- Word: change text inside runs; assigning `paragraph.text` drops the paragraph's run formatting. Chinese, Japanese, and Korean text needs a `w:eastAsia` font in addition to `run.font.name`.
- PowerPoint: python-pptx cannot measure whether text fits its box; the one render below checks overflow and overlap.
- Excel: openpyxl writes formulas without calculated values; use `document_recalculate` when results must show. Writing a pandas DataFrame over an existing workbook drops its other sheets, formulas, and formatting.
- Deliver once: when you create or rewrite a document, deck, or workbook with a script, save it, then check it with `document_render` at most once. If that render shows text cut off or overlapping, fix just that in the file and do not render again; otherwise the file is final. Then open it once with `dfOpen("App", "/absolute/path")`. Do not tweak the layout further, re-render, or check it in the app and overwrite it from the command line; `dfOpen` on a file the app already shows reloads it from disk.

Keep the original file unless the user asks to replace it.
