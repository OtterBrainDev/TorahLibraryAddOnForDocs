#!/usr/bin/env python3
"""Turn survey.py's output into the committed survey data.

    python3 -I tools/edition-survey/summarize.py SURVEY.jsonl

Writes docs/edition-survey/editions.csv (one row per edition and language)
and docs/edition-survey/works.csv (one row per work: what was sampled), and
prints the totals docs/edition-survey.md quotes. Reads the registered
editions from apps-script/server/source-text.gs and the hand review from
tools/edition-survey/reviewed.json.
"""
import collections, csv, json, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'docs', 'edition-survey')


def registered():
    src = open(os.path.join(ROOT, 'apps-script', 'server', 'source-text.gs'), encoding='utf-8').read()
    table = src[src.index('var SOURCE_COMMENTARY_EDITIONS_'):src.index('];', src.index('var SOURCE_COMMENTARY_EDITIONS_'))]
    out = {}
    for m in re.finditer(r"title: '((?:[^'\\]|\\.)*)', profile: '([a-z-]+)'", table):
        out[m.group(1).replace("\\'", "'")] = m.group(2)
    return out


def main():
    rows = [json.loads(l) for l in open(sys.argv[1], encoding='utf-8')]
    reg = registered()
    reviewed = json.load(open(os.path.join(ROOT, 'tools', 'edition-survey', 'reviewed.json'), encoding='utf-8'))['commentary']
    editions = collections.OrderedDict()
    works = []
    for r in rows:
        sampled = [s for s in r['samples'] if 'versions' in s]
        errors = [s for s in r['samples'] if 'error' in s]
        seen = set()
        for s in sampled:
            for v in s['versions']:
                key = (v['versionTitle'], v['actualLanguage'] or v['language'] or '')
                seen.add(key)
                e = editions.setdefault(key, collections.Counter())
                e['passages'] += v['passages']
                for f in ('notes', 'passages_with_notes', 'malformed_notes', 'mixed', 'all_bold', 'bold', 'plain',
                          'brackets', 'bracket_letters', 'with_brackets', 'unbalanced', 'text_note_marks'):
                    e[f] += v[f]
                for f, n in v['sups'].items():
                    e['sup_' + f] += n
                e['family:' + str(v.get('languageFamilyName') or '')] += 1
                e['cat:' + ' / '.join(r['categories'][:2])] += 1
        for key in seen:
            editions[key]['works'] += 1
            editions[key]['work:' + r['work']] += 1
        catalog = len(r.get('catalog') or [])
        works.append({'work': r['work'], 'categories': ' / '.join(r['categories']), 'dependence': r.get('dependence') or '',
                      'editions_in_catalog': catalog, 'editions_sampled': len(seen),
                      'sections_sampled': '; '.join(s['ref'] for s in sampled),
                      'not_sampled': r.get('unsampled') or '; '.join('%s (%s)' % (s['ref'], s['error']) for s in errors)})
    os.makedirs(OUT, exist_ok=True)
    fields = ['edition', 'language', 'family', 'works', 'main_categories', 'passages',
              'notes', 'passages_with_notes', 'malformed_notes', 'note_end_marks', 'unmarked_sup_markers',
              'other_sup', 'bracketed_number_marks', 'mixed_bold_passages', 'all_bold_passages', 'bold_share',
              'bracket_passages', 'unbalanced_bracket_passages', 'bracket_share',
              'commentary', 'notes_status']
    totals = collections.Counter()
    with open(os.path.join(OUT, 'editions.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.writer(f, lineterminator='\n')
        w.writerow(fields)
        for (title, lang), e in sorted(editions.items(), key=lambda x: (x[0][1] != 'en', x[0][1], x[0][0].lower())):
            letters = max(1, e['bold'] + e['plain'])
            fam = max((k for k in e if k.startswith('family:')), key=lambda k: e[k])[7:]
            cats = '; '.join(k[4:] for k, _ in sorted(((k, n) for k, n in e.items() if k.startswith('cat:')), key=lambda x: -x[1])[:3])
            if title in reg and lang == 'en': com = 'registered: ' + reg[title]
            elif title in reviewed: com = 'reviewed, not registered: ' + reviewed[title]
            elif lang != 'en' and (e['mixed'] or e['with_brackets']): com = 'not surveyed: profiles are English-only'
            elif e['mixed'] >= 3 and e['mixed'] >= 0.15 * e['passages']: com = 'unreviewed: mixed bold'
            else: com = ''
            odd = e['sup_endFootnote'] + e['sup_marker_orphan'] + e['malformed_notes']
            if e['notes'] and not odd: ns = 'marked notes'
            elif e['notes'] or odd: ns = 'marked notes with unusual markup'
            elif e['sup_plain_mark'] or e['text_note_marks']: ns = 'possible unmarked notes (check)'
            else: ns = 'none seen'
            totals['editions'] += 1
            totals['editions_' + ('en' if lang == 'en' else 'other')] += 1
            totals['with_notes'] += bool(e['notes'])
            totals['passages'] += e['passages']
            totals['notes'] += e['notes']
            w.writerow([title, lang, fam, e['works'], cats, e['passages'],
                        e['notes'], e['passages_with_notes'], e['malformed_notes'], e['sup_endFootnote'], e['sup_marker_orphan'],
                        e['sup_plain_mark'] + e['sup_plain_other'] + e['sup_other_class'], e['text_note_marks'],
                        e['mixed'], e['all_bold'], '%.2f' % (e['bold'] / letters),
                        e['with_brackets'], e['unbalanced'], '%.2f' % (e['bracket_letters'] / letters), com, ns])
    with open(os.path.join(OUT, 'works.csv'), 'w', newline='', encoding='utf-8') as f:
        w = csv.DictWriter(f, fieldnames=list(works[0].keys()), lineterminator='\n')
        w.writeheader()
        for row in works: w.writerow(row)
    totals['works'] = len(works)
    totals['works_sampled'] = sum(1 for x in works if x['sections_sampled'])
    totals['works_with_a_translation'] = sum(1 for r in rows if any(v['actualLanguage'] != 'he' for s in r['samples'] for v in s.get('versions', [])))
    print(json.dumps(totals, indent=1))


if __name__ == '__main__':
    main()
