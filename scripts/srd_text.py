"""Read the SRD chapters (Markdown with HTML tables) as plain lines, headings and tables."""
from html import unescape
import re

TABLE = re.compile(r'<table.*?</table>', re.S)
ROW = re.compile(r'<tr.*?</tr>', re.S)
CELL = re.compile(r'<t[hd]\b[^>]*>(.*?)</t[hd]>', re.S)


def plain(text):
    """Drop markup, keep the words exactly as the SRD prints them."""
    text = re.sub(r'<br\s*/?>', ' ', text)
    text = re.sub(r'\*{4}[IN]\*\* ', '**', text)  # The letter stands for an icon of the printed book.
    text = unescape(re.sub(r'<[^>]+>', '', text))
    text = re.sub(r'!\[[^\]]*\]\([^)]*\)', '', text)
    text = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', text)
    text = re.sub(r'\[([^\]]+)\]\[[^\]]*\]', r'\1', text)
    text = re.sub(r'\[([^\]]+)\](?!\()', r'\1', text)
    text = re.sub(r'\*+', '', text)
    text = re.sub(r'(?<!\w)_([^_]+)_(?!\w)', r'\1', text)
    return re.sub(r'[ \t\xa0]+', ' ', text).replace('\\', '').strip()


def tables(markdown):
    """Every table with its caption and rows of plain cells."""
    found = []
    for block in TABLE.findall(markdown):
        caption = re.search(r'<caption.*?</caption>', block, re.S)
        rows = [[plain(' '.join(cell.split())) for cell in CELL.findall(row)] for row in ROW.findall(block)]
        found.append({'caption': plain(' '.join(caption.group(0).split())) if caption else '', 'rows': [row for row in rows if row]})
    return found


def table(markdown, caption):
    for candidate in tables(markdown):
        if candidate['caption'].startswith(caption):
            return candidate['rows']
    raise ValueError(f'Table not found: {caption}')


def lines(markdown, rules=False):
    """Lines without tables, examples and page furniture. `rules` keeps the `---` that ends a stat block."""
    kept = []
    for line in TABLE.sub('', markdown).splitlines():
        line = line.replace('&nbsp;', ' ')
        if line.lstrip().startswith(('>', '[![', '{:')) or line.strip() == '---' and not rules:
            continue
        kept.append(line.rstrip())
    return kept


def paragraphs(source):
    """Plain paragraphs; list items keep a bullet."""
    result = []
    for line in source:
        if not line.strip() or line.lstrip().startswith('#') or re.fullmatch(r'[|\-: ]+', line.strip()):
            continue
        bullet = re.match(r'\s*[*-]\s+(.*)$', line)
        text = plain(bullet.group(1) if bullet else line)
        if text and result and not bullet and text[0].islower() and result[-1][-1].isalpha():
            result[-1] += ' ' + text
        elif text:
            result.append(('• ' if bullet else '') + text)
    return '\n'.join(result)


def sections(source, depth):
    """Split lines on headings of exactly `depth`; a higher heading closes the section."""
    result, current = [], None
    for line in source:
        heading = re.match(r'(#+)\s+(.*)$', line)
        if heading and len(heading.group(1)) <= depth:
            current = None
            if len(heading.group(1)) == depth:
                current = (plain(heading.group(2)), [])
                result.append(current)
            continue
        if current:
            current[1].append(line)
    return result
