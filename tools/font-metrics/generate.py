#!/usr/bin/env python3
"""How wide and how tall each picker font sets text.

Reads the font files themselves, from a checkout of github.com/google/fonts,
for every font in the pickers (FONT_PICKER_HEBREW and FONT_PICKER_OTHER in
apps-script/shared/fonts/js.html), and writes the table the Slides add-on
estimates a text box's capacity with (apps-script-slides/server/slides-capacity.gs):

  apps-script-slides/server/font-metrics.gs    (server: the overflow warning)
  apps-script-slides/slides/font-metrics.html  (client: Preferences' caption)

Both are generated from the same data, and test/tests/font-metrics.test.js
checks that they agree. Never edit them by hand; re-run this instead.

For each font:

  he     average advance, in em, of one visible character of pointed Hebrew
         (HEBREW_SAMPLE: letters, spaces and punctuation; the vowel points and
         cantillation marks take no width and are not counted). Present when
         the font has the Hebrew letters.
  latin  the same over LATIN_SAMPLE. Present when the font has Latin letters.
  line   line height in em from the hhea table: (ascender - descender + lineGap) / unitsPerEm.
  as     for a font that is not a Google Font (Arial, Times New Roman, Calibri,
         Georgia), the metric-compatible Google Font that was measured instead.

A picker font with no file and no stand-in (Verdana) is left out; the reader
of the table falls back to its defaults.

Usage (see README.md in this folder):

  python3 generate.py /path/to/google-fonts-checkout

Needs fontTools (pip install fonttools). A development tool only: nothing in
this folder is pushed to Apps Script.
"""

import json
import os
import re
import sys
import unicodedata

from fontTools.ttLib import TTFont

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
PICKERS = os.path.join(REPO, 'apps-script/shared/fonts/js.html')

# Genesis 1:1-5 as Sefaria serves it: vowels, cantillation, maqaf, paseq and
# sof pasuq.
HEBREW_SAMPLE = (
    'בְּרֵאשִׁ֖ית בָּרָ֣א אֱלֹהִ֑ים אֵ֥ת הַשָּׁמַ֖יִם וְאֵ֥ת הָאָֽרֶץ׃ '
    'וְהָאָ֗רֶץ הָיְתָ֥ה תֹ֙הוּ֙ וָבֹ֔הוּ וְחֹ֖שֶׁךְ עַל־פְּנֵ֣י תְה֑וֹם '
    'וְר֣וּחַ אֱלֹהִ֔ים מְרַחֶ֖פֶת עַל־פְּנֵ֥י הַמָּֽיִם׃ '
    'וַיֹּ֥אמֶר אֱלֹהִ֖ים יְהִ֣י א֑וֹר וַֽיְהִי־אֽוֹר׃ '
    'וַיַּ֧רְא אֱלֹהִ֛ים אֶת־הָא֖וֹר כִּי־ט֑וֹב וַיַּבְדֵּ֣ל אֱלֹהִ֔ים '
    'בֵּ֥ין הָא֖וֹר וּבֵ֥ין הַחֹֽשֶׁךְ׃ '
    'וַיִּקְרָ֨א אֱלֹהִ֤ים ׀ לָאוֹר֙ י֔וֹם וְלַחֹ֖שֶׁךְ קָ֣רָא לָ֑יְלָה '
    'וַֽיְהִי־עֶ֥רֶב וַֽיְהִי־בֹ֖קֶר י֥וֹם אֶחָֽד׃'
)

# The same verses in English (JPS 1917, public domain).
LATIN_SAMPLE = (
    'In the beginning God created the heaven and the earth. '
    'Now the earth was unformed and void, and darkness was upon the face of the deep; '
    'and the spirit of God hovered over the face of the waters. '
    'And God said: "Let there be light." And there was light. '
    'And God saw the light, that it was good; and God divided the light from the darkness. '
    'And God called the light Day, and the darkness He called Night. '
    'And there was evening and there was morning, one day.'
)

HEBREW_LETTERS = range(0x05D0, 0x05EB)
LATIN_LETTERS = list(range(0x41, 0x5B)) + list(range(0x61, 0x7B))

# Picker fonts Google Fonts does not serve, and the Google Font drawn to the
# same metrics as each (the "metric-compatible" families).
STAND_INS = {
    'Arial': 'Arimo',
    'Times New Roman': 'Tinos',
    'Calibri': 'Carlito',
    'Georgia': 'Gelasio',
}

# What the Slides add-on's reference numbers assume (docs/slides-addon.md):
# stop if the font files stop agreeing on the line heights.
EXPECTED_LINE = {'Noto Sans Hebrew': 1.36, 'Noto Serif Hebrew': 1.186}


def visible(text):
    """The characters that take room: not the marks (Mn, Me) or format characters (Cf)."""
    return [ch for ch in text if unicodedata.category(ch) not in ('Mn', 'Me', 'Cf')]


def picker_fonts():
    with open(PICKERS, encoding='utf-8') as handle:
        source = handle.read()
    names = []
    for variable in ('FONT_PICKER_HEBREW', 'FONT_PICKER_OTHER'):
        match = re.search(r'var %s = \[(.*?)\];' % variable, source, re.S)
        if not match:
            sys.exit('%s not found in %s' % (variable, PICKERS))
        names += re.findall(r"'([^']+)'", match.group(1))
    return names


def family_directories(checkout):
    """Family name -> directory, from every METADATA.pb in the checkout."""
    found = {}
    for licence in ('ofl', 'apache', 'ufl'):
        root = os.path.join(checkout, licence)
        if not os.path.isdir(root):
            continue
        for entry in sorted(os.listdir(root)):
            path = os.path.join(root, entry, 'METADATA.pb')
            if not os.path.isfile(path):
                continue
            with open(path, encoding='utf-8') as handle:
                match = re.search(r'^name:\s*"([^"]*)"', handle.read(), re.M)
            if match:
                found[match.group(1)] = os.path.join(root, entry)
    return found


def regular_file(directory):
    with open(os.path.join(directory, 'METADATA.pb'), encoding='utf-8') as handle:
        files = re.findall(r'filename:\s*"([^"]+)"', handle.read())
    # The upright regular (or the upright variable font), else the first listed.
    files.sort(key=lambda name: (1 if 'Italic' in name else 0, 0 if re.search(r'(-Regular|\[)', name) else 1))
    return os.path.join(directory, files[0])


def average_advance(font, sample):
    """Mean advance in em over the sample's visible characters the font has."""
    cmap = font.getBestCmap()
    advances = font['hmtx']
    had = [advances[cmap[ord(ch)]][0] for ch in visible(sample) if ord(ch) in cmap]
    return round(sum(had) / len(had) / font['head'].unitsPerEm, 4)


def measure(path):
    font = TTFont(path, lazy=True)
    cmap = font.getBestCmap()
    hhea = font['hhea']
    entry = {}
    if all(cp in cmap for cp in HEBREW_LETTERS):
        entry['he'] = average_advance(font, HEBREW_SAMPLE)
    if all(cp in cmap for cp in LATIN_LETTERS):
        entry['latin'] = average_advance(font, LATIN_SAMPLE)
    entry['line'] = round((hhea.ascent - hhea.descent + hhea.lineGap) / font['head'].unitsPerEm, 3)
    return entry


def main(checkout):
    directories = family_directories(checkout)
    data = {}
    left_out = []
    for name in picker_fonts():
        family = STAND_INS.get(name, name)
        if family not in directories:
            left_out.append(name)
            continue
        entry = measure(regular_file(directories[family]))
        if family != name:
            entry['as'] = family
        data[name] = entry
    for name, line in EXPECTED_LINE.items():
        if name not in data or 'he' not in data[name]:
            sys.exit('%s was not measured; check the checkout (see README.md).' % name)
        if abs(data[name]['line'] - line) > 0.0005:
            sys.exit('%s: hhea line height is %s, not %s. The reference capacity in '
                     'slides-capacity.gs assumes it; revisit both.' % (name, data[name]['line'], line))

    data = dict(sorted(data.items()))
    body = json.dumps(data, indent=2, ensure_ascii=True)
    header = ('Generated by tools/font-metrics/generate.py from the font files in google/fonts. '
              'Do not edit; re-run the generator. For each picker font: "he" and "latin", the '
              'average advance in em of a visible character of pointed Hebrew and of English; '
              '"line", the hhea line height in em; "as", the metric-compatible Google Font '
              'measured for a font Google Fonts does not serve.')

    os.makedirs(os.path.join(REPO, 'apps-script-slides/server'), exist_ok=True)
    with open(os.path.join(REPO, 'apps-script-slides/server/font-metrics.gs'), 'w', encoding='utf-8') as out:
        out.write('// %s\n// See apps-script-slides/server/slides-capacity.gs.\n' % header)
        out.write('var FONT_METRICS_ = %s;\n' % body)

    os.makedirs(os.path.join(REPO, 'apps-script-slides/slides'), exist_ok=True)
    with open(os.path.join(REPO, 'apps-script-slides/slides/font-metrics.html'), 'w', encoding='utf-8') as out:
        out.write('<script>\n// %s\n// See slides/preferences.html.\n' % header)
        out.write('var FONT_METRICS = %s;\n</script>\n' % body)

    print('%d fonts measured.' % len(data))
    if left_out:
        print('No font file and no stand-in (left out): %s' % ', '.join(left_out))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])
