# Font metrics

How wide and how tall each font in the pickers sets text: the average advance
of a visible character, in em, and the line height. The Slides add-on uses the
table to estimate how much of a text box a source will fill before it inserts
(`apps-script-slides/server/slides-capacity.gs`), and to convert the *Warn
before long inserts* setting into a share of the box.

`generate.py` reads the font files themselves and writes:

- `apps-script-slides/server/font-metrics.gs` (the insert's estimate)
- `apps-script-slides/slides/font-metrics.html` (the preview twin: Preferences' caption)

Both come from the same run; `test/tests/font-metrics.test.js` checks that they
agree. Do not edit them by hand.

Development tooling only: nothing in this folder is pushed to Apps Script, and
the add-ons depend on no package.

## What is measured

The fonts are the pickers' own list (`FONT_PICKER_HEBREW` and
`FONT_PICKER_OTHER` in `apps-script/shared/fonts/js.html`), read from that file,
so a font added to a picker is measured at the next run.

| Field | Meaning |
| --- | --- |
| `he` | Average advance, in em, of one visible character of pointed Hebrew (Genesis 1:1–5 with vowels and cantillation). Vowel points and cantillation marks take no width and are not counted, as the insert's character count leaves them out. Present when the font has the Hebrew letters. |
| `latin` | The same over the English of those verses. Present when the font has Latin letters. |
| `line` | Line height in em, from the `hhea` table: (ascender − descender + lineGap) / unitsPerEm. |
| `as` | For a font Google Fonts does not serve, the metric-compatible Google Font measured in its place: Arial → Arimo, Times New Roman → Tinos, Calibri → Carlito, Georgia → Gelasio. |

A character the font has no glyph for (a maqaf or sof pasuq, in some) is left
out of that font's average. Verdana has no file and no stand-in in Google
Fonts, so it has no entry; the estimate uses its defaults for it.

The generator stops if Noto Sans Hebrew's or Noto Serif Hebrew's line height
is no longer 1.360 / 1.186: the reference capacity in `slides-capacity.gs`
is defined at Noto Sans Hebrew, and both have to be looked at together.

That reference also carries Noto Sans Hebrew's advance (0.4354), written out
in `slides-capacity.gs`. If a new run measures a different number,
`test/tests/slides-capacity.test.js` fails. Do not just copy the new number
across: it changes what every stored *Warn before long inserts* setting means,
so it is the owner's decision.

## Regenerating

Re-run it when a font is added to a picker, or Google Fonts updates a family.

```bash
# Only METADATA.pb and the font files of the families measured (~30 MB).
git clone --depth 1 --filter=blob:none --no-checkout https://github.com/google/fonts.git /tmp/gfonts
cd /tmp/gfonts
git sparse-checkout set --no-cone '/*/*/METADATA.pb'
git checkout
git sparse-checkout add $(grep -lE '^name: "(Alef|Arimo|Assistant|Bellefair|Bona Nova|Cardo|Carlito|Crimson Text|David Libre|EB Garamond|Frank Ruhl Libre|Gelasio|Heebo|IBM Plex Sans Hebrew|Miriam Libre|Noto Rashi Hebrew|Noto Sans Hebrew|Noto Serif Hebrew|Open Sans|Roboto|Rubik|Secular One|Suez One|Tinos|Varela Round)"$' */*/METADATA.pb | xargs -n1 dirname | sed 's|^|/|; s|$|/*.ttf|')
git checkout
cd -

python3 -m venv /tmp/fontvenv && /tmp/fontvenv/bin/pip install fonttools
/tmp/fontvenv/bin/python tools/font-metrics/generate.py /tmp/gfonts
npm test
```
