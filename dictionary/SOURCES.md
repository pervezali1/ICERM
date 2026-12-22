# Sources, credits and licences

The dictionary's word data (`data/*.json`) is put together by `tools/build.py` from the sources below. All of them were shortened, cleaned and rearranged.

| What | Source | Licence |
|---|---|---|
| Sindhi meanings (`s`) | *Sindhi Open Lexicon Master Dataset*, version 1.0 (2026), the "English → Sindhi" list. Publisher: SindhiLanguage.org, https://sindhilanguage.org/. Prepared and curated by Amar Fayaz Buriro (امر فياض ٻرڙو). https://zenodo.org/records/20175520 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Older Sindhi words (`m`) | Parmanand Mewaram, *A Sindhi-English Dictionary*, 1910, from the same dataset, which credits the Digital Dictionaries of South Asia, University of Chicago. Turned round from Sindhi → English, and used only for common words the list above lacks | The dictionary is in the public domain in the United States; dataset CC BY 4.0 |
| English explanations, examples, most IPA, some Sindhi (`e`, `i`, `k`), and links between word forms | [English Wiktionary](https://en.wiktionary.org/) and its contributors, through the machine-readable extract at https://kaikki.org/ (Tatu Ylonen, *Wiktextract: Wiktionary as Machine-Readable Structured Data*, LREC 2022) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| IPA for words without one in Wiktionary | The CMU Pronouncing Dictionary, Carnegie Mellon University, converted to IPA | BSD-style |
| Which part of speech comes first | Word counts from WordNet 3.1, Princeton University; for the small words of English, a list made by hand (`tools/order.txt`) | [WordNet licence](https://wordnet.princeton.edu/license-and-commercial-use) |
| How common a word is (order of the word list) | [wordfreq](https://github.com/rspeer/wordfreq) 3.1.1, Robyn Speer | Data CC BY-SA 4.0 |
| Sindhi typeface | Lateef, SIL Global (`fonts/OFL.txt`) | SIL Open Font License 1.1 |
| Drafts (`d`) | Written for this dictionary by Claude, an AI. **Not checked by a Sindhi reader** | |

Because parts of it come from Wiktionary, the combined word data in `data/` is shared under CC BY-SA 4.0. Anyone who reuses it must credit the sources above.

The Lexicon file also holds lists named Official Terms, Haematology, Print Technology and Trade & Commerce. Their names match dictionaries of the Sindhi Language Authority, whose website reserves its rights, so they are not used here.

## What was changed in the Sindhi

- Headwords: labels such as "(v)" became parts of speech, compounds are written the way Wiktionary writes them ("over seer" → *overseer*), and spelling slips were corrected by hand (`tools/spelling.txt`).
- Damaged entries: stray Latin notes and unmatched brackets were repaired by rule. While reading through about 1,000 of the commonest words, terms that belong to another word were removed and the main meaning was moved to the front (`tools/fixes.txt`). The remaining entries have not been read.

## Correcting the Sindhi

- `tools/drafts.txt` holds the drafts, one word per line. Correct the Sindhi there. Put `+` in front of a word once a Sindhi reader has approved it, and the "not checked yet" label disappears.
- `tools/fixes.txt` moves terms of a Lexicon entry to the front or drops them.

Then rebuild:

1. Get `sindhi_open_lexicon_master_223342.sqlite` (Zenodo), `kaikki.org-dictionary-English.jsonl.gz` (kaikki.org), WordNet's `index.sense`, the CMU dictionary as JSON, and a list of common English words, one per line, commonest first. `titles.txt` is the list of all English headwords in the kaikki.org file.
2. `python3 tools/build.py LEXICON WIKT INDEX.SENSE CMU RANK TITLES words` writes `words.txt`, the words to look up (start with an empty WIKT file, and repeat steps 2 and 3 once so that base forms are included).
3. `python3 tools/wikt.py kaikki.org-dictionary-English.jsonl.gz words.txt wikt.jsonl`
4. `python3 tools/build.py LEXICON WIKT INDEX.SENSE CMU RANK TITLES`
5. `node --test tests/dictionary.test.js`
