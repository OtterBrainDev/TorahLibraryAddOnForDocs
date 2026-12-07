#!/usr/bin/env python3
"""Survey every edition of Sefaria's base texts for commentary and note markup.

For each work in Sefaria's table of contents that is not a commentary (plus
Midrash and Targum), fetch its first and last section in every edition of
every language family it has, and record, per edition and passage, how it uses
bold, brackets and footnote markup. Writes one JSON line per work, resumable.

    python3 -I tools/edition-survey/survey.py OUT.jsonl [--limit N]

Takes about an hour, a few requests a second. The output holds no source
text beyond short excerpts of unusual passages; summarize.py turns it into
docs/edition-survey/editions.csv. See docs/edition-survey.md.
"""
import html, json, os, re, sys, time, urllib.error, urllib.parse, urllib.request

API = 'https://www.sefaria.org/api'
UA = {'User-Agent': 'edition-convention-survey/1.0'}
PAUSE = 0.4


def get(url):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 429:
                time.sleep(5 * (attempt + 1)); continue
            if e.code in (400, 404):
                return {'error': e.code}
            time.sleep(3)
        except Exception:
            time.sleep(3)
    return {'error': 'failed'}


def works():
    """Base works: not commentaries; Midrash and Targum dependants included."""
    out = []
    def walk(node, path):
        if isinstance(node, list):
            for x in node:
                walk(x, path)
            return
        if 'contents' in node:
            walk(node['contents'], path + [node.get('category')])
            return
        if 'title' in node:
            dep = (node.get('dependence') or '').lower()
            if not dep or dep in ('midrash', 'targum'):
                out.append([node['title'], node.get('categories') or path, node.get('dependence')])
    walk(get(API + '/index'), [])
    return out


# --- markup reading -------------------------------------------------------
TAG = re.compile(r'<(/?)([a-zA-Z][a-zA-Z0-9]*)([^>]*?)(/?)>')


def tokens(s):
    out, pos = [], 0
    for m in TAG.finditer(s):
        if m.start() > pos:
            out.append(('text', s[pos:m.start()]))
        cls = re.search(r'class\s*=\s*"([^"]*)"', m.group(3))
        out.append(('close' if m.group(1) else 'open', m.group(2).lower(),
                    cls.group(1).split() if cls else [], m.group(0)))
        pos = m.end()
    if pos < len(s):
        out.append(('text', s[pos:]))
    return out


def match_end(toks, i):
    """Index of the tag closing toks[i], or None."""
    name, depth = toks[i][1], 0
    for j in range(i, len(toks)):
        t = toks[j]
        if t[0] == 'open' and t[1] == name and not t[3].endswith('/>'):
            depth += 1
        elif t[0] == 'close' and t[1] == name:
            depth -= 1
            if depth == 0:
                return j
    return None


def notes_and_rest(s):
    """The add-on's note rule (server/source-text.gs sourceTextExtractNotes_):
    an i.footnote, with the sup just before it as its marker."""
    toks = tokens(s)
    main, notes, malformed, i = [], 0, 0, 0
    while i < len(toks):
        t = toks[i]
        if t[0] == 'open' and t[1] == 'sup':
            e = match_end(toks, i)
            if e is not None:
                n = e + 1
                while n < len(toks) and toks[n][0] == 'text' and not html.unescape(toks[n][1]).strip():
                    n += 1
                if n < len(toks) and toks[n][0] == 'open' and toks[n][1] == 'i' and 'footnote' in toks[n][2]:
                    f = match_end(toks, n)
                    if f is not None:
                        notes += 1; i = f + 1; continue
        if t[0] == 'open' and t[1] == 'i' and 'footnote' in t[2]:
            f = match_end(toks, i)
            if f is None:
                malformed += 1
            else:
                notes += 1; i = f + 1; continue
        main.append(t); i += 1
    return notes, malformed, main


def letters(text):
    return len(re.findall(r'\w', html.unescape(text)))


def passage(s):
    notes, malformed, main = notes_and_rest(s)
    bold = plain = 0
    depth = 0
    sups = {'marker_orphan': 0, 'endFootnote': 0, 'other_class': 0, 'plain_mark': 0, 'plain_other': 0}
    tags = set()
    i = 0
    while i < len(main):
        t = main[i]
        if t[0] == 'text':
            n = letters(t[1])
            if depth: bold += n
            else: plain += n
        else:
            tags.add(t[1] + ''.join('.' + c for c in t[2]))
            if t[1] in ('b', 'strong'):
                depth = max(0, depth + (-1 if t[0] == 'close' else 1))
            if t[0] == 'open' and t[1] == 'sup':
                e = match_end(main, i)
                inner = ''.join(x[1] for x in main[i + 1:e] if x[0] == 'text') if e else ''
                if 'footnote-marker' in t[2]: sups['marker_orphan'] += 1
                elif 'endFootnote' in t[2]: sups['endFootnote'] += 1
                elif t[2]: sups['other_class'] += 1
                elif re.fullmatch(r'\s*(\d{1,3}|[a-z]|[*†‡])\s*', html.unescape(inner)): sups['plain_mark'] += 1
                else: sups['plain_other'] += 1
        i += 1
    text = html.unescape(''.join(t[1] for t in main if t[0] == 'text'))
    br = re.findall(r'\[[^\[\]]*\]', text)
    depth_b, bad = 0, False
    for ch in text:
        if ch == '[': depth_b += 1
        elif ch == ']':
            depth_b -= 1
            if depth_b < 0: bad = True
    return {
        'notes': notes, 'malformed_notes': malformed, 'bold': bold, 'plain': plain,
        'brackets': len(br), 'bracket_letters': sum(letters(x) for x in br),
        'unbalanced': bad or depth_b != 0, 'text_note_marks': len(re.findall(r'\[\d{1,3}\]|\(\d{1,3}\)', text)),
        'sups': sups, 'tags': sorted(tags),
    }


def flat(t):
    if isinstance(t, list):
        return [y for x in t for y in flat(x)]
    return [t] if isinstance(t, str) and t.strip() else []


def survey_version(v):
    segs = [passage(s) for s in flat(v.get('text'))]
    agg = {'passages': len(segs)}
    for key in ('notes', 'malformed_notes', 'bold', 'plain', 'brackets', 'bracket_letters', 'text_note_marks'):
        agg[key] = sum(s[key] for s in segs)
    agg['passages_with_notes'] = sum(1 for s in segs if s['notes'])
    agg['mixed'] = sum(1 for s in segs if s['bold'] >= 3 and s['plain'] >= 3)
    agg['all_bold'] = sum(1 for s in segs if s['bold'] >= 3 and s['plain'] < 3)
    agg['unbalanced'] = sum(1 for s in segs if s['unbalanced'])
    agg['with_brackets'] = sum(1 for s in segs if s['brackets'] or s['unbalanced'])
    agg['sups'] = {k: sum(s['sups'][k] for s in segs) for k in segs[0]['sups']} if segs else {}
    agg['tags'] = sorted(set(t for s in segs for t in s['tags']))
    return agg


def main():
    out_path = sys.argv[1]
    limit = int(sys.argv[sys.argv.index('--limit') + 1]) if '--limit' in sys.argv else None
    done = set()
    if os.path.exists(out_path):
        for line in open(out_path):
            try: done.add(json.loads(line)['work'])
            except Exception: pass
    todo = [w for w in works() if w[0] not in done][:limit]
    with open(out_path, 'a') as out:
        for title, cats, dep in todo:
            rec = {'work': title, 'categories': cats, 'dependence': dep, 'samples': []}
            q = urllib.parse.quote(title)
            meta = get(API + '/ref/' + q); time.sleep(PAUSE)
            catalog = get(API + '/texts/versions/' + q); time.sleep(PAUSE)
            families = []
            for v in catalog if isinstance(catalog, list) else []:
                f = str(v.get('languageFamilyName') or '').strip().lower()
                if f and '|' not in f and f not in families: families.append(f)
            rec['catalog'] = [{'versionTitle': v.get('versionTitle'), 'languageFamilyName': v.get('languageFamilyName'),
                               'actualLanguage': v.get('actualLanguage'), 'status': v.get('status'),
                               'license': v.get('license'), 'versionSource': v.get('versionSource')}
                              for v in (catalog if isinstance(catalog, list) else [])]
            nav = (meta or {}).get('navigation_refs') or {}
            refs = []
            for k in ('first_available_section_ref', 'last_subref'):
                r = nav.get(k)
                if r and r not in refs: refs.append(r)
            if not refs: rec['unsampled'] = meta.get('error') or meta.get('node_type') or 'no section'
            for r in refs:
                params = [('version', f + '|all') for f in families] + [('fill_in_missing_segments', '0'), ('return_format', 'default')]
                d = get(API + '/v3/texts/' + urllib.parse.quote(r) + '?' + urllib.parse.urlencode(params)); time.sleep(PAUSE)
                if 'versions' not in d:
                    rec['samples'].append({'ref': r, 'error': d.get('error')}); continue
                vs = []
                for v in d['versions']:
                    a = survey_version(v)
                    a.update({'versionTitle': v.get('versionTitle'), 'language': v.get('language'),
                              'actualLanguage': v.get('actualLanguage'), 'languageFamilyName': v.get('languageFamilyName')})
                    vs.append(a)
                rec['samples'].append({'ref': d.get('ref', r), 'versions': vs})
            out.write(json.dumps(rec, ensure_ascii=False) + '\n'); out.flush()


if __name__ == '__main__':
    main()
