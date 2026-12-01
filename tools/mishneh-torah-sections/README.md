# Mishneh Torah sections

The names each section of the Mishneh Torah is cited by, and the title Sefaria
files it under (`apps-script/server/citation-abbreviations.gs`,
`expandCitationAbbreviations_`).

Readers cite Rambam as "Hil. Shabbat 1:1". Sefaria files that section as
"Mishneh Torah, Sabbath" and accepts only the spellings it has registered for
it: "Mishneh Torah, Hilchot Shabbos" is one, "Hilchot Shabbat" and "Mishneh
Torah, Hilchot Shabbat" are not, and neither is any "Hilchot ..." form without
the work's name. Its Name API does not map the rest (it answers "Hilchot
Shabbat" with a topic). So the add-on carries the list.

`generate.py` writes `apps-script/server/mishneh-torah-sections.gs` from
Sefaria's own records: the table of contents lists the sections (88), and each
section's index lists its title variants. `corrections.txt` is applied on top:
names Sefaria lists under the wrong section, and names it does not list.

```bash
python3 tools/mishneh-torah-sections/generate.py
```

Read-only; one request a second, about two minutes. Do not edit
`mishneh-torah-sections.gs` by hand. To add or correct a name, add a line to
`corrections.txt` and re-run.
