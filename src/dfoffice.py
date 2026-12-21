"""Deepfall office helpers for the two gaps python-docx leaves; import, don't run."""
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
    """Print what is on disk now: docx paragraphs with 粗/编号 marks, pptx slide texts, or xlsx rows with formula values."""
    path = str(path)
    if path.lower().endswith('.pptx'):
        import pptx
        for i, slide in enumerate(pptx.Presentation(path).slides, 1):
            print(i, [s.text_frame.text for s in slide.shapes if s.has_text_frame and s.text_frame.text.strip()])
    elif path.lower().endswith('.docx'):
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
