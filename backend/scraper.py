#!/usr/bin/env python3
"""
Recipe scraper service using recipe-scrapers library.
This script scrapes recipe data from URLs and returns JSON data.
"""

import sys
import json
import re
import cloudscraper
from recipe_scrapers import scrape_html

PAGE_TEXT_CAP = 20000


def _normalize(line):
    return re.sub(r'[^a-z0-9]+', '', line.lower())


def _find_article_body(node):
    """Recursively find a JSON-LD articleBody string."""
    if isinstance(node, dict):
        body = node.get('articleBody')
        if isinstance(body, str) and len(body.strip()) > 100:
            return body.strip()
        for v in node.values():
            found = _find_article_body(v)
            if found:
                return found
    elif isinstance(node, list):
        for v in node:
            found = _find_article_body(v)
            if found:
                return found
    return None


MIN_PAGE_TEXT = 300
JUNK_ATTR = re.compile(r'comment|related|sidebar|newsletter|share|ad-|promo|review', re.I)


def _strip_inline_markdown(line):
    """Drop links and inline emphasis (**x**, __x__, *x*, _x_) so the AI isn't nudged into markdown.
    `- ` bullets are kept (`* `/`+ `/`• ` bullets become `- `)."""
    line = re.sub(r'\*\\|\\\*', '', line)  # escaped footnote stars (`\*`, `*\Of`)
    line = re.sub(r'\\([_\[\]()#`])', r'\1', line)
    line = re.sub(r'^([*+•])\s+', '- ', line)
    line = re.sub(r'!?\[([^\]]*)\]\([^)]*\)', r'\1', line)
    line = re.sub(r'(\*\*|__)(?=\S)(.+?)(?<=\S)\1', r'\2', line)
    line = re.sub(r'(?<![\w*])\*(?=\S)([^*\n]+?)(?<=\S)\*(?![\w*])', r'\1', line)
    line = re.sub(r'(?<![\w])_(?=\S)([^_\n]+?)(?<=\S)_(?![\w])', r'\1', line)
    return line


DATE_ONLY = re.compile(
    r'^(?:(?:updated|published|posted|last\s+updated|originally\s+published)\s*:?\s*)?'
    r'(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:\d{1,2}(?:st|nd|rd|th)?\s*,?\s*)?\d{4}'
    r'|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{4}-\d{2}-\d{2})$', re.I)
WHY_LABEL = re.compile(r'^why\s+(?:this|it|these)\s+works?\W*$', re.I)


def _tokens(line):
    return set(re.findall(r'[a-z0-9]+', line.lower()))


def _fuzzy_known(n, toks, known_list, known_tokens):
    """True if a short line is contained in / contains / heavily overlaps a known ingredient."""
    if len(n) < 8:
        return False
    for k, kt in zip(known_list, known_tokens):
        if len(k) < 8:
            continue
        if n in k or k in n:
            return True
        if toks and kt:
            inter = len(toks & kt)
            if inter / max(len(toks), len(kt)) >= 0.8 and inter >= 3:
                return True
    return False


def _postprocess(text, ingredients, instructions, why_label=None):
    """Convert headings, trim nutrition, drop ingredient/instruction duplicates, cap length."""
    known = set()
    ing_norm = []
    for item in list(ingredients or []) + re.split(r'\n+', instructions or ''):
        n = _normalize(item)
        if len(n) > 3:
            known.add(n)
    for item in ingredients or []:
        n = _normalize(item)
        if len(n) > 3:
            ing_norm.append((n, _tokens(item)))
    known_list = [n for n, _ in ing_norm]
    known_tokens = [t for _, t in ing_norm]
    known_blob = '|'.join(known)
    skip_headers = {'ingredients', 'instructions', 'directions', 'method', 'preparation', 'steps'}

    H = '\x00'  # marks header lines during processing
    out = []
    for raw in text.splitlines():
        stripped = raw.strip()
        if not stripped:
            if out and out[-1] != '':
                out.append('')
            continue
        m = re.match(r'^#{1,6}\s+(.*)$', stripped)
        if m:
            header = m.group(1).replace('*', '').strip()
            if DATE_ONLY.match(header):
                continue
            if re.match(r'^nutrition facts?\b', header, re.I) or header.lower() == 'nutrition':
                break
            if len(header) > 100:
                out.append(header)  # paragraph mis-marked as heading
            elif header.lower().rstrip(':') not in skip_headers:
                out.append(H + '*%s*' % header)
            continue
        if re.match(r'^\W*nutrition facts?\b', stripped, re.I):
            break
        body = re.sub(r'^[-*+]\s+|^\d+[.)]\s+', '', stripped)
        n = _normalize(body)
        if n and (n in known or (len(n) >= 12 and n in known_blob)):
            continue
        if n and len(stripped) < 150 and _fuzzy_known(n, _tokens(body), known_list, known_tokens):
            continue
        if DATE_ONLY.match(stripped.strip('*_ ')):
            continue
        out.append(_strip_inline_markdown(stripped))

    # Drop headers left with no content, and orphaned label lines ("To Serve:")
    def is_label(l):
        return (not l.startswith(H) and l.endswith(':') and len(l) <= 40
                and not re.match(r'^[-*+•]\s|^\d+[.)]\s', l))

    cleaned = []
    for i, line in enumerate(out):
        nxt = next((l for l in out[i + 1:] if l != ''), None)
        if line.startswith(H):
            if nxt is None or nxt.startswith(H):
                continue
            line = line[1:]
        elif is_label(line):
            # label whose following content was dropped (nothing, a header, or another label)
            if nxt is None or nxt.startswith(H) or is_label(nxt):
                continue
        cleaned.append(line)
    # A dropped-content label may have followed a blank-collapsed gap: tidy trailing blanks
    while cleaned and cleaned[-1] == '':
        cleaned.pop()
    if why_label and cleaned and re.match(r'^[-*+•]\s', cleaned[0]):
        cleaned.insert(0, '*%s*' % why_label)
    result = re.sub(r'\n{3,}', '\n\n', '\n'.join(cleaned)).strip()
    return result[:PAGE_TEXT_CAP] or None


def _bs4_text(soup):
    """Heuristic fallback: headings/paragraphs/list items from <main> (else <body>) as markdown-ish text."""
    root = soup.find('main') or soup.find('body')
    if not root:
        return None
    for el in root.find_all(['script', 'style', 'nav', 'header', 'footer', 'aside',
                             'form', 'button', 'figure', 'noscript']):
        el.decompose()
    for el in root.find_all(True):
        attrs = getattr(el, 'attrs', None) or {}
        ident = ' '.join([str(attrs.get('id') or '')] + list(attrs.get('class') or []))
        if ident and JUNK_ATTR.search(ident):
            el.decompose()
    lines = []
    for el in root.find_all(['h2', 'h3', 'h4', 'p', 'li']):
        t = re.sub(r'\s+', ' ', el.get_text(' ', strip=True))
        if not t:
            continue
        if el.name in ('h2', 'h3', 'h4'):
            t = '## ' + t
        if lines and lines[-1] == t:
            continue
        lines.append(t)
    return '\n\n'.join(lines) or None


FAQ_ITEM = re.compile(r'(accordion|faq|qa)[-_]?item(?!container)|^AccordionItemWrapper|faq[-_]?(entry|question-wrap)', re.I)
FAQ_LABEL = re.compile(r'label|title|question|header|summary|trigger|heading', re.I)
FAQ_CONTENT = re.compile(r'content|panel|body|answer|collapse', re.I)
FAQ_HEADING = re.compile(r'^(?:#+\s*)?[\w’\'& -]{0,40}\b(?:faqs?|frequently asked questions)\b\W*$', re.I)


def _clean_text(el):
    t = re.sub(r'\s+', ' ', el.get_text(' ', strip=True)).strip()
    return re.sub(r'\s+([.,;:!?)\]’”])', r'\1', t)


def _faq_from_jsonld(node, out):
    """Collect (question, answer) pairs from JSON-LD FAQPage / Question nodes."""
    if isinstance(node, list):
        for v in node:
            _faq_from_jsonld(v, out)
    elif isinstance(node, dict):
        types = node.get('@type')
        types = types if isinstance(types, list) else [types]
        if 'Question' in types:
            q = node.get('name')
            a = node.get('acceptedAnswer')
            a = a[0] if isinstance(a, list) and a else a
            a = a.get('text') if isinstance(a, dict) else None
            if isinstance(q, str) and isinstance(a, str):
                from bs4 import BeautifulSoup
                a = _clean_text(BeautifulSoup(a, 'html.parser'))
                if q.strip() and a:
                    out.append((q.strip(), a))
            return
        for v in node.values():
            if isinstance(v, (dict, list)):
                _faq_from_jsonld(v, out)


def _class_str(el):
    attrs = getattr(el, 'attrs', None) or {}
    return ' '.join(list(attrs.get('class') or []) + [str(attrs.get('id') or '')])


def _faq_from_html(soup):
    """Collect (question, answer) pairs from <details> and accordion/FAQ markup."""
    pairs = []
    for d in soup.find_all('details'):
        s = d.find('summary')
        if not s:
            continue
        q = _clean_text(s)
        s.extract()
        a = '\n'.join(_clean_text(p) for p in d.find_all(['p', 'li']) if _clean_text(p)) or _clean_text(d)
        pairs.append((q, a))
    for item in soup.find_all(lambda el: el.name in ('div', 'li', 'section') and FAQ_ITEM.search(_class_str(el))):
        label = item.find(lambda el: el.name != 'button' and FAQ_LABEL.search(_class_str(el)))
        content = item.find(lambda el: FAQ_CONTENT.search(_class_str(el)) and el is not label)
        if not label or not content:
            continue
        q = _clean_text(label)
        # Accordions are also used for video embeds and "more recipes" carousels: require a question
        if not q.endswith('?') and not re.search(r'faq', _class_str(item), re.I):
            continue
        paras = [_clean_text(p) for p in content.find_all(['p', 'li'])]
        a = '\n'.join(p for p in paras if p) or _clean_text(content)
        pairs.append((q, a))
    return pairs


def extract_faq(soup):
    """Return the page's FAQ as [(question, answer)], deduplicated; empty if none."""
    pairs = []
    try:
        for tag in soup.find_all('script', type='application/ld+json'):
            try:
                _faq_from_jsonld(json.loads(tag.string or tag.get_text()), pairs)
            except Exception:
                continue
        if not pairs:
            pairs = _faq_from_html(soup)
    except Exception:
        return []
    seen, out = set(), []
    for q, a in pairs:
        a = re.sub(r'\s*\b(?:read|see|learn) more\s*:?\s*$', '', a, flags=re.I).strip()
        if not q or not a or len(q) > 200 or len(a) < 20:
            continue
        k = _normalize(q)
        if k in seen:
            continue
        seen.add(k)
        out.append((q, a))
    return out


def _with_faq(text, faq):
    """Insert FAQ entries missing from text: after an 'FAQs' heading line if present, else at the end."""
    if not text or not faq:
        return text
    norm = _normalize(text)
    missing = [(q, a) for q, a in faq if _normalize(a)[:200] not in norm]
    if not missing:
        return text
    block = []
    for q, a in missing:
        block += ['## ' + q, '', a, '']
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if FAQ_HEADING.match(line.strip()):
            # Keep the heading as a plain line: a header directly followed by a header gets dropped
            heading = re.sub(r'^#+\s*', '', line.strip())
            return '\n'.join(lines[:i] + ['', heading, ''] + block + lines[i + 1:])
    return text.rstrip() + '\n\nFAQs\n\n' + '\n'.join(block)


def _find_why_label(soup):
    """Text of a 'Why This Works' / 'Why It Works' label element, if the page has one."""
    try:
        for el in soup.find_all(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'p', 'div', 'span']):
            t = re.sub(r'\s+', ' ', el.get_text(' ', strip=True))
            if len(t) <= 30 and WHY_LABEL.match(t):
                return t.rstrip(':').strip()
    except Exception:
        pass
    return None


def extract_page_text(html, ingredients, instructions):
    """Extract author text (headnote, tips, notes) from the page. Returns None on failure."""
    try:
        soup = None
        why_label = None
        faq = []
        try:
            from bs4 import BeautifulSoup
            soup = BeautifulSoup(html, 'html.parser')
            why_label = _find_why_label(soup)
            faq = extract_faq(BeautifulSoup(html, 'html.parser'))
            for tag in soup.find_all('script', type='application/ld+json'):
                try:
                    found = _find_article_body(json.loads(tag.string or tag.get_text()))
                except Exception:
                    continue
                if found:
                    r = _postprocess(_with_faq(found, faq), ingredients, instructions, why_label)
                    if r:
                        return r
                    break
        except Exception:
            pass

        best = None

        def consider(text):
            nonlocal best
            if not text:
                return False
            r = _postprocess(_with_faq(text, faq), ingredients, instructions, why_label)
            if r and (best is None or len(r) > len(best)):
                best = r
            return bool(best) and len(best) >= MIN_PAGE_TEXT

        import trafilatura
        kwargs = dict(include_comments=False, include_tables=False,
                      include_links=False, output_format='markdown')
        if consider(trafilatura.extract(html, **kwargs)):
            return best
        try:
            if consider(trafilatura.extract(html, favor_recall=True, **kwargs)):
                return best
        except Exception:
            pass
        try:
            if soup is None:
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(html, 'html.parser')
            consider(_bs4_text(soup))
        except Exception:
            pass
        return best
    except Exception:
        return None


def scrape_recipe(url):
    """
    Scrape a recipe from the given URL using recipe-scrapers.

    Args:
        url (str): The URL of the recipe to scrape

    Returns:
        dict: Recipe data in a standardized format
    """
    try:
        # Use cloudscraper to bypass bot protection
        scraper_session = cloudscraper.create_scraper(
            browser={
                'browser': 'chrome',
                'platform': 'windows',
                'desktop': True
            }
        )

        # Fetch the page with cloudscraper
        response = scraper_session.get(url, timeout=15)
        response.raise_for_status()

        # Pass the HTML to scrape_html
        scraper = scrape_html(response.text, url, supported_only=False)

        # Extract basic data
        data = {
            'name': scraper.title(),
            'description': scraper.description(),
            'ingredients': scraper.ingredients(),
            'instructions': scraper.instructions(),
            'image': scraper.image(),
            'sourceUrl': url,
            'author': scraper.author(),
            'host': scraper.host(),
            'canonical_url': scraper.canonical_url(),
            'language': scraper.language(),
            'site_name': scraper.site_name(),
            'yields': scraper.yields(),
        }

        data['pageText'] = extract_page_text(
            response.text, data['ingredients'], data['instructions']
        )

        # Add optional time data if available
        try:
            data['totalTimeMinutes'] = scraper.total_time()
        except:
            data['totalTimeMinutes'] = None

        try:
            data['prepTimeMinutes'] = scraper.prep_time()
        except:
            data['prepTimeMinutes'] = None

        try:
            data['cookTimeMinutes'] = scraper.cook_time()
        except:
            data['cookTimeMinutes'] = None

        # Add optional category data
        try:
            data['category'] = scraper.category()
        except:
            data['category'] = None

        try:
            data['cuisine'] = scraper.cuisine()
        except:
            data['cuisine'] = None

        # Add ratings if available
        try:
            data['ratings'] = scraper.ratings()
        except:
            data['ratings'] = None

        try:
            data['ratings_count'] = scraper.ratings_count()
        except:
            data['ratings_count'] = None

        # Add nutrients if available
        try:
            data['nutrients'] = scraper.nutrients()
        except:
            data['nutrients'] = None

        return data

    except Exception as e:
        return {
            'error': str(e),
            'url': url
        }

def main():
    """Main function to handle command line arguments."""
    if len(sys.argv) != 2:
        print(json.dumps({'error': 'Usage: python scraper.py <url>'}))
        sys.exit(1)

    url = sys.argv[1]
    result = scrape_recipe(url)
    print(json.dumps(result, ensure_ascii=False))

if __name__ == '__main__':
    main()