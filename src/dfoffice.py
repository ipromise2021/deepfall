"""Deepfall office helpers: the two gaps python-docx leaves, show(), and outline() that writes a whole
.pptx, .docx or .xlsx from a compact JSON outline. Import them, or run: dfoffice.py outline /abs/out.pptx < outline.json"""
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.text.paragraph import Paragraph


def _el(tag, **attrs):
    e = OxmlElement('w:' + tag)
    for k, v in attrs.items(): e.set(qn('w:' + k), str(v))
    return e


def insert_after(par, *texts):
    """Insert paragraphs right after `par`, in order, with its style; returns them."""
    out = []
    for t in texts:
        (out[-1] if out else par)._p.addnext(_el('p'))
        p = Paragraph((out[-1] if out else par)._p.getnext(), par._parent)
        p.style = par.style; p.add_run(t); out.append(p)
    return out


def _numbering(doc):
    try: return doc.part.numbering_part.element
    except (KeyError, NotImplementedError):  # a file that never had a list carries no numbering.xml
        from docx.opc.constants import CONTENT_TYPE, RELATIONSHIP_TYPE
        from docx.opc.packuri import PackURI
        from docx.parts.numbering import NumberingPart
        part = NumberingPart(PackURI('/word/numbering.xml'), CONTENT_TYPE.WML_NUMBERING, parse_xml('<w:numbering %s/>' % nsdecls('w')), doc.part.package)
        doc.part.relate_to(part, RELATIONSHIP_TYPE.NUMBERING)
        return part.element


def set_list(doc, pars, ordered=True):
    """Make `pars` one fresh list that starts at 1 (1. 2. 3. or bullets)."""
    numbering = _numbering(doc)
    nid = 1 + max([int(x) for x in numbering.xpath('//w:abstractNum/@w:abstractNumId | //w:num/@w:numId')] or [0])
    lvl = _el('lvl', ilvl=0)
    for tag, val in (('start', 1), ('numFmt', 'decimal' if ordered else 'bullet'), ('lvlText', '%1.' if ordered else '•')):
        lvl.append(_el(tag, val=val))
    ppr = _el('pPr'); ppr.append(_el('ind', left=420, hanging=420)); lvl.append(ppr)
    absn = _el('abstractNum', abstractNumId=nid); absn.append(lvl)
    first = numbering.find(qn('w:num'))
    first.addprevious(absn) if first is not None else numbering.append(absn)  # schema: abstractNum before num
    num = _el('num', numId=nid); num.append(_el('abstractNumId', val=nid)); numbering.append(num)
    for p in pars:
        p_pr = p._p.get_or_add_pPr()
        for old in p_pr.findall(qn('w:numPr')): p_pr.remove(old)
        n = _el('numPr'); n.append(_el('ilvl', val=0)); n.append(_el('numId', val=nid))
        p_pr.insert(1 if p_pr.find(qn('w:pStyle')) is not None else 0, n)


def show(path):
    """Print what is on disk now: docx paragraphs with 粗/编号 marks, pptx slides' text, or xlsx rows with formula values."""
    path = str(path)
    if path.endswith('.pptx'):
        import pptx
        for i, slide in enumerate(pptx.Presentation(path).slides, 1):
            texts = [s.text_frame.text.replace('\n', ' / ') for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()]
            print(i, ' | '.join(texts + ['[表格 %d×%d]' % (len(s.table.rows), len(s.table.columns)) for s in slide.shapes if s.has_table]))
    elif path.endswith('.docx'):
        import docx
        for i, p in enumerate(docx.Document(path).paragraphs):
            listed = p._p.find('.//' + qn('w:numId')) is not None or p.style.element.find('.//' + qn('w:numId')) is not None
            runs = [r for r in p.runs if r.text.strip()]
            bold = bool(runs) and all(r.bold or (r.bold is None and p.style.font.bold) for r in runs)
            print(i, '[编号] ' * listed + '[粗] ' * bold + p.text)
    else:
        import openpyxl
        f, v = (openpyxl.load_workbook(path, data_only=d).active for d in (False, True))
        for row, vals in zip(f.iter_rows(), v.iter_rows(values_only=True)):
            print(row[0].row, [c.value if not str(c.value).startswith('=') else f'{c.value}' + (f'（值 {x}）' if x is not None else '') for c, x in zip(row, vals)])


# Outline to file (#586): layout, sizes and Chinese fonts are decided here, so a deck, report or workbook costs a few
# hundred tokens of outline instead of a fresh layout script. Only python-pptx, python-docx and openpyxl.
EA, LATIN = 'PingFang SC', 'Helvetica Neue'
INK, ACCENT, SOFT = '1F2D3D', '2E6FD8', 'EEF3FB'


def _items(xs, level=0):
    """Bullets as (level, text); a nested list holds the items one level below."""
    for x in xs or []:
        yield from (_items(x, level + 1) if isinstance(x, list) else [(level, str(x))])


def _units(text):
    """Width in half-ems: a CJK or full-width character is one em, anything else half."""
    return sum(2 if ch >= '⺀' else 1 for ch in str(text))


def outline(spec, path):
    """Write the outline `spec` to `path` as .pptx, .docx or .xlsx (by its extension); returns the path."""
    path = str(path)
    {'pptx': _deck, 'docx': _report, 'xlsx': _book}[path.rsplit('.', 1)[-1].lower()](spec, path)
    return path


def _deck(spec, path):
    import os
    from pptx import Presentation
    from pptx.dml.color import RGBColor
    from pptx.enum.shapes import MSO_SHAPE
    from pptx.enum.text import MSO_AUTO_SIZE, PP_ALIGN
    from pptx.oxml.ns import qn as aqn
    from pptx.util import Inches, Pt
    prs = Presentation()
    prs.slide_width, prs.slide_height = 12192000, 6858000  # 16:9, 13.333 × 7.5 in

    def font(run, size, color, bold):
        run.font.size, run.font.bold, run.font.name = Pt(size), bold, LATIN
        run.font.color.rgb = RGBColor.from_string(color)
        rpr = run._r.get_or_add_rPr()
        for tag in ('a:ea', 'a:cs'):  # without an East Asian face Chinese can fall back to boxes; after a:latin, as the schema orders
            if rpr.find(aqn(tag)) is None: rpr.append(rpr.makeelement(aqn(tag), {}))
            rpr.find(aqn(tag)).set('typeface', EA)

    def box(slide, x, y, w, h, fill):
        shape = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
        shape.line.fill.background(); shape.shadow.inherit = False
        shape.fill.solid(); shape.fill.fore_color.rgb = RGBColor.from_string(fill)

    def fit(lines, w, h):
        """The largest size from 24 pt down to 14 pt at which the wrapped bullets fit the box."""
        for size in range(24, 13, -2):
            rows = sum(1 + int(_units(t) * size / 144 / (w - 0.4 * lv - 0.4)) for lv, t in lines)
            if rows * size * 1.15 / 72 + len(lines) * size * 0.45 / 72 <= h: return size
        return 14

    def text(slide, x, y, w, h, lines, size=None, color=INK, bold=False, align=None):
        """Bullets (level >= 0, hanging indent per level) or plain lines (level -1), wrapped, shrunk to fit."""
        tf = slide.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)).text_frame
        tf.word_wrap, tf.auto_size = True, MSO_AUTO_SIZE.TEXT_TO_FIT_SHAPE
        size = size or fit(lines, w, h)
        for i, (lv, t) in enumerate(lines):
            p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
            p.line_spacing, p.space_after = 1.15, Pt(size * 0.45)
            if align is not None: p.alignment = align
            if lv >= 0:
                ppr = p._p.get_or_add_pPr()
                ppr.set('marL', str(Inches(0.32 + 0.4 * lv))); ppr.set('indent', str(-Inches(0.3)))
                ppr.append(ppr.makeelement(aqn('a:buChar'), {'char': '•' if lv == 0 else '–'}))
            run = p.add_run(); run.text = t
            font(run, size - 2 * max(lv, 0), color, bold)

    cover = prs.slides.add_slide(prs.slide_layouts[6])
    box(cover, 0, 0, 13.333, 7.5, ACCENT)
    text(cover, 0.9, 2.3, 11.5, 1.7, [(-1, spec.get('title', ''))], 40, 'FFFFFF', True)
    if spec.get('subtitle'): text(cover, 0.9, 4.1, 11.5, 1.2, [(-1, spec['subtitle'])], 20, 'FFFFFF')
    top, height = 1.6, 5.5
    for page in spec.get('slides', []):
        slide = prs.slides.add_slide(prs.slide_layouts[6])
        text(slide, 0.6, 0.35, 12.1, 0.9, [(-1, page.get('title', ''))], 30, INK, True)
        box(slide, 0.6, 1.22, 1.2, 0.06, ACCENT)
        if page.get('compare'):  # two or three columns, each a title and bullets
            cols = page['compare'][:3]
            w = (12.1 - 0.4 * (len(cols) - 1)) / len(cols)
            for i, col in enumerate(cols):
                x = 0.6 + i * (w + 0.4)
                box(slide, x, top, w, height, SOFT)
                text(slide, x + 0.25, top + 0.2, w - 0.5, 0.7, [(-1, col.get('title', ''))], 22, ACCENT, True)
                text(slide, x + 0.25, top + 1.0, w - 0.5, height - 1.2, list(_items(col.get('bullets'))))
        elif page.get('table'):  # the first row is the header
            rows = page['table']
            ncol, size = max(len(r) for r in rows), 16 if len(rows) <= 8 else 12
            table = slide.shapes.add_table(len(rows), ncol, Inches(0.6), Inches(top), Inches(12.1), Inches(min(height, 0.5 * len(rows)))).table
            for r, row in enumerate(rows):
                for c in range(ncol):
                    run = table.cell(r, c).text_frame.paragraphs[0].add_run()
                    run.text = str(row[c]) if c < len(row) else ''
                    font(run, size, 'FFFFFF' if r == 0 else INK, r == 0)
        else:  # bullets, with a picture or a placeholder for one on the right
            lines, picture = list(_items(page.get('bullets'))), page.get('image')
            w = 6.6 if picture else 12.1
            if lines: text(slide, 0.6, top, w, height, lines)
            if picture and os.path.isfile(str(picture)):
                slide.shapes.add_picture(str(picture), Inches(7.5), Inches(top), width=Inches(5.2))
            elif picture:
                box(slide, 7.5, top, 5.2, 4.2, SOFT)
                text(slide, 7.7, top + 1.7, 4.8, 1, [(-1, '配图：' + str(picture))], 16, ACCENT, align=PP_ALIGN.CENTER)
        if page.get('notes'): slide.notes_slide.notes_text_frame.text = str(page['notes'])
    prs.save(path)


def _report(spec, path):
    import docx
    from docx.shared import Pt
    doc = docx.Document()
    for name in ('Normal', 'Title', 'Heading 1', 'Heading 2', 'Heading 3', 'List Bullet', 'List Bullet 2', 'List Number'):
        fonts = doc.styles[name].element.get_or_add_rPr().get_or_add_rFonts()  # an East Asian face, not the theme's
        for k in ('ascii', 'hAnsi', 'eastAsia'): fonts.set(qn('w:' + k), EA if k == 'eastAsia' else LATIN)
        for k in ('asciiTheme', 'hAnsiTheme', 'eastAsiaTheme'): fonts.attrib.pop(qn('w:' + k), None)
    doc.styles['Normal'].font.size = Pt(11)
    doc.styles['Normal'].paragraph_format.line_spacing = 1.3
    if spec.get('title'): doc.add_heading(spec['title'], 0)

    def section(sec, level):
        if sec.get('heading'): doc.add_heading(sec['heading'], min(level, 3))
        for t in [sec['text']] if isinstance(sec.get('text'), str) else sec.get('text', []): doc.add_paragraph(str(t))
        for lv, t in _items(sec.get('bullets')): doc.add_paragraph(t, 'List Bullet 2' if lv else 'List Bullet')
        for _, t in _items(sec.get('numbered')): doc.add_paragraph(t, 'List Number')
        if sec.get('table'):  # the first row is the header
            rows = sec['table']
            table = doc.add_table(len(rows), max(len(r) for r in rows), 'Light Grid Accent 1')
            for r, row in enumerate(rows):
                for c, v in enumerate(row): table.cell(r, c).text = str(v)
        for sub in sec.get('sections', []): section(sub, level + 1)
    for sec in spec.get('sections', []): section(sec, 1)
    doc.save(path)


def _book(spec, path):
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter
    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for sheet in spec.get('sheets', []):
        ws = wb.create_sheet(str(sheet.get('name') or 'Sheet%d' % (len(wb.sheetnames) + 1))[:31])
        for row in sheet.get('rows', []): ws.append(row)
        for cell in ws[1]:  # the first row is the header
            cell.font, cell.fill = Font(bold=True, color='FFFFFF', name=EA), PatternFill('solid', fgColor=ACCENT)
            cell.alignment = Alignment(horizontal='center', vertical='center')
        ws.freeze_panes = 'A2'
        for col in ws.columns:  # a formula counts as ten half-ems
            width = max((10 if str(c.value).startswith('=') else _units(c.value) for c in col if c.value is not None), default=8)
            ws.column_dimensions[get_column_letter(col[0].column)].width = min(60, width + 3)
    wb.save(path)


if __name__ == '__main__':
    import json, sys
    if len(sys.argv) != 3 or sys.argv[1] != 'outline': sys.exit('用法：dfoffice.py outline /绝对路径/文件.pptx|.docx|.xlsx < 提纲.json')
    show(outline(json.load(sys.stdin), sys.argv[2]))
