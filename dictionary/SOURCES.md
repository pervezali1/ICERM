# Sources, credits and licences

The dictionary's word data (`data/*.json`) is put together by `tools/build.py` and `tools/pronounce.py` from the sources below. All of them were shortened, cleaned and rearranged.

| What | Source | Licence |
|---|---|---|
| Sindhi meanings (`s`) | *Sindhi Open Lexicon Master Dataset*, version 1.0 (2026), the "English → Sindhi" list. Publisher: SindhiLanguage.org, https://sindhilanguage.org/. Prepared and curated by Amar Fayaz Buriro (امر فياض ٻرڙو). https://zenodo.org/records/20175520 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Older Sindhi words (`m`) | Parmanand Mewaram, *A Sindhi-English Dictionary*, 1910, from the same dataset, which credits the Digital Dictionaries of South Asia, University of Chicago. Turned round from Sindhi → English, and used only for common words the list above lacks | The dictionary is in the public domain in the United States; dataset CC BY 4.0 |
| English explanations, examples, some Sindhi (`e`, `k`), links between word forms, and the pronunciation of words that Misaki lacks | [English Wiktionary](https://en.wiktionary.org/) and its contributors, through the machine-readable extract at https://kaikki.org/ (Tatu Ylonen, *Wiktextract: Wiktionary as Machine-Readable Structured Data*, LREC 2022) | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Pronunciations (`p`) | [Misaki](https://github.com/hexgrad/misaki) by hexgrad: its American and British word lists, converted to signs by `tools/signs.py`. Stress marks are placed with the help of Wiktionary, and a few words were set by hand (`tools/sounds.txt`) | [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Recorded voice (`audio/`) | Made for this dictionary with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) by hexgrad, a computer voice: *af_heart* for American and *bf_emma* for British | Model: [Apache 2.0](https://www.apache.org/licenses/LICENSE-2.0) |
| Pronunciation of words in neither | The CMU Pronouncing Dictionary, Carnegie Mellon University, converted to IPA | BSD-style |
| Which part of speech comes first | Word counts from WordNet 3.1, Princeton University; for the small words of English, a list made by hand (`tools/order.txt`) | [WordNet licence](https://wordnet.princeton.edu/license-and-commercial-use) |
| How common a word is (order of the word list) | [wordfreq](https://github.com/rspeer/wordfreq) 3.1.1, Robyn Speer | Data CC BY-SA 4.0 |
| Sindhi to English (`data/sd/`) | The list above turned round, together with the two Sindhi to English lists of the same *Sindhi Open Lexicon*: Mewaram 1910, and an older dictionary written in Devanagari that the dataset calls "Devanagari/Sindhi → English" and does not name | Both dictionaries are in the public domain in the United States; dataset CC BY 4.0 |
| Sindhi proverbs and idioms (`tools/idioms-sd.txt`) | Traditional sayings. Their wording was compared with printed collections of proverbs, among them Rochiram Gajumal's *Hand-Book of Sindhi Proverbs*, and with the example sayings in the Comprehensive Sindhi Dictionary. The word-for-word and English meanings were written for this dictionary by Claude, an AI. **Not checked by a Sindhi reader** | |
| English idioms, proverbs and Gen Z slang (`tools/idioms-en.txt`) | Common sayings. Which slang is in use was looked up in two published lists (WeAreTeachers and FamilyEducation, December 2026). The Sindhi meanings, English explanations and examples were written for this dictionary by Claude, an AI. **The Sindhi is not checked by a Sindhi reader** | |
| Lessons, word of the day (`tools/learn.txt`) | Written for this dictionary by Claude, an AI, with the words of the dictionary wherever it has them. **Not checked by a Sindhi reader**, apart from the sentences under "With friends and family", which a Sindhi reader sent | |
| Grammar lessons of "Learn English" (`tools/grammar.txt`) and their practice (`tools/practice.txt`) | Written for this dictionary by Claude, an AI: the explanations, the examples, their Sindhi and the questions. **Not checked by a teacher or a Sindhi reader** | |
| Translator (`translator/`) | [IndicTrans2](https://github.com/AI4Bharat/IndicTrans2) by AI4Bharat, the distilled English to Indic model with 200 million parameters, taught more natural Sindhi by `tools/teach.py` and made smaller by `tools/translator.py`. It runs in [ONNX Runtime Web](https://onnxruntime.ai/) by Microsoft | Both MIT (`translator/LICENSES.txt`) |
| English checker (`english/`) | [gec-t5_small](https://huggingface.co/Unbabel/gec-t5_small) by Unbabel, based on [T5](https://huggingface.co/google-t5/t5-small) by Google, made smaller by `tools/english.py`. It runs in the engine of the translator | Apache 2.0 (`english/LICENSES.txt`) |
| Photo reader (`photo/`) | [Tesseract](https://github.com/tesseract-ocr/tesseract) in the browser build [tesseract.js-core](https://github.com/naptha/tesseract.js-core) 7.0.0, with the English data of [tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast) | Apache 2.0; Leptonica BSD 2-clause (`photo/LICENSES.txt`) |
| Everyday phrases, names and corrections of the translator (`tools/translate.txt`) | Written for this dictionary by Claude, an AI. **Not checked by a Sindhi reader**, but for the lines with `say+`, which a Sindhi reader wrote | |
| Paragraphs that the translator learned from (`tools/paragraphs.txt`) | The first eight and the last 46 lines, English and Sindhi, are by a Sindhi reader. The others were written for this dictionary by Claude, an AI, after their model. **Not checked by a Sindhi reader** | |
| Ordinary sentences that it learned from as well (`tools/keep.txt`) | The English is from the examples of [Wiktionary](https://en.wiktionary.org/), the Sindhi from the translator before it was taught, put right by rule | CC BY-SA 4.0 |
| Sindhi labels and texts of the app itself (`text.js`, `index.html`) | Written for this dictionary by Claude, an AI. **Not checked by a Sindhi reader** | |
| Look of the app | The owner's "Sindhi Heritage" design | |
| Sindhi typeface | Lateef, SIL Global (`fonts/OFL.txt`) | SIL Open Font License 1.1 |
| Drafts (`d`), none at present | Written for this dictionary by Claude, an AI. **Not checked by a Sindhi reader** | |
| Checked drafts (`c`), 1,480 words | Written for this dictionary by Claude, an AI, then approved or corrected by a Sindhi reader: 272 one by one, the others as a whole | |

Because parts of it come from Wiktionary, the combined word data in `data/` is shared under CC BY-SA 4.0. Anyone who reuses it must credit the sources above.

The Lexicon file also holds lists named Official Terms, Haematology, Print Technology and Trade & Commerce. Their names match dictionaries of the Sindhi Language Authority, whose website reserves its rights, so they are not used here.

## Pronunciation and sound

American pronunciations use the signs of Google's dictionary and the New Oxford American Dictionary (hope /hōp/, water /ˈwôdər/), and British ones use IPA, as Google does for British English. The signs were not copied from either dictionary: they are converted from Misaki's phonemes, so a word can differ from Google in detail. The voice reads the same phonemes, so signs and sound agree.

Single words among the 20,000 commonest in English, words that are said in two ways (*record*), the English idioms and proverbs, and the example sentences of the grammar lessons have a recording. Others are read by the voice of the reader's device.

## What was changed in the Sindhi

- Headwords: labels such as "(v)" became parts of speech, compounds are written the way Wiktionary writes them ("over seer" → *overseer*), and spelling slips were corrected by hand (`tools/spelling.txt`).
- Damaged entries: stray Latin notes and unmatched brackets were repaired by rule. While reading through about 1,000 of the commonest words, terms that belong to another word were removed and the main meaning was moved to the front (`tools/fixes.txt`). The remaining entries have not been read.

## Correcting the Sindhi

- `tools/drafts.txt` holds the drafts, one word per line. Correct the Sindhi there. Put `+` in front of a word once a Sindhi reader has approved it: the "not checked yet" label disappears, and the line comes first on the page, exactly as it is written there.
- `tools/fixes.txt` moves terms of a Lexicon entry to the front or drops them.
- `tools/explain.txt` leaves out or adds an English explanation, for example where Wiktionary shows an informal use without saying so. A few explanations of everyday words (*don't*, *panda*, *TV*) were written there by Claude.
- `tools/forms.txt` says which entry a typed form opens (*wi-fi* → *wifi*), or that it opens none: *James* is no form of *jam*.
- The translator changes a habit into something going on now where the English says "is … -ing" (`now` in `translate-text.js`), after a Sindhi reader's own sentences.

A final ه is written the way a Sindhi reader asked for: ڳالھ, ويساھ, پنجاھ with one ھ, and بہ, تہ, نہ. The lists in `tools/` may keep the old spelling (ڳالهه, به): every tool that writes data puts it right with `tools/spelling.py`. The page has the same rules in `spelling.js`, for the translator's answers and for words that are typed or saved in the old spelling. After a change of the rules, change both files, then run `tools/spelling.py` and steps 7 to 11.

Then rebuild:

1. Get `sindhi_open_lexicon_master_223342.sqlite` (Zenodo), `kaikki.org-dictionary-English.jsonl.gz` (kaikki.org), WordNet's `index.sense`, the CMU dictionary as JSON, and a list of common English words, one per line, commonest first. `titles.txt` is the list of all English headwords in the kaikki.org file.
2. `python3 tools/build.py LEXICON WIKT INDEX.SENSE CMU RANK TITLES words` writes `words.txt`, the words to look up (start with an empty WIKT file, and repeat steps 2 and 3 once so that base forms are included).
3. `python3 tools/wikt.py kaikki.org-dictionary-English.jsonl.gz words.txt wikt.jsonl`
4. `python3 tools/build.py LEXICON WIKT INDEX.SENSE CMU RANK TITLES`
5. `python3 tools/pronounce.py MISAKI_DIR RANK say.jsonl` turns the pronunciations into signs. MISAKI_DIR holds `us_gold.json`, `us_silver.json`, `gb_gold.json` and `gb_silver.json` from Misaki. Run it after every `build.py`.
6. If `say.jsonl` asks for clips that are not in `audio/`: `python3 tools/voice.py say.jsonl KOKORO_DIR`, then steps 4 and 5 again. All clips take about an hour on four processor cores. `--again us/h/hope` makes one anew. What is read before and after a word decides how cleanly it starts and ends: `voice.py` has the rule, and `tools/takes.txt` the words that came out clearer another way. After any change to the clips, `python3 tools/pack.py` bundles them again for the offline download.
7. `python3 tools/learn.py`, then `python3 tools/sindhi.py LEXICON`, for the lessons and the Sindhi to English side. Run `sindhi.py` again after every `build.py`.
8. `python3 tools/sayings.py` for the idioms and proverbs. If an English one was added or reworded, `python3 tools/sayings.py say.jsonl` (needs the misaki package), then `voice.py` and `pack.py` as in step 6.
9. `python3 tools/grammar.py` for the grammar lessons and the practice questions. If the English of an example was added or changed, `python3 tools/grammar.py say.jsonl` (needs the misaki package), delete the clip of the old sentence in `audio/*/grammar/`, then `voice.py` and `pack.py` as in step 6.
10. `python3 tools/translate.py` for the lists of the translator. The model itself only has to be built again when it changes: `python3 tools/teach.py MODEL PIECES TAUGHT.npz` when `tools/paragraphs.txt` has changed (about half an hour on four processor cores, and the result has to be read again), then `python3 tools/translator.py MODEL PIECES ENGINE TAUGHT.npz` (about half a minute). The scripts say where to get what they need. The same goes for the English checker, `python3 tools/english.py MODEL`, and for the photo reader, `python3 tools/photo.py CORE ENGLISH`.
11. `node --test tests/dictionary.test.js`

## The translator

English sentences become Sindhi on the reader's own device. The page asks before it downloads the model (109 MB, once), keeps it in the browser's storage, and sends nothing that is typed anywhere. The link to Google Translate opens Google's page with the text, and only when it is tapped.

- A sentence in `tools/translate.txt`, an idiom or proverb, or a single word of the dictionary is shown from there, without the model.
- Places, some names, addresses, phone numbers and times do not go through the model, which would spell them wrongly. They are put into the Sindhi sentence afterwards.
- A paragraph is read in runs of up to five sentences, so that who is meant by "she" or "them", and تون or توهان, stay the same all through. If something seems to be missing from the answer, its sentences are read one by one instead (`full` in `translate-text.js`).
- The model finds a few answers for every text. The page takes the likeliest one that has the numbers, the names of people (`person` in `tools/translate.txt`) and the members of the family that the English has, and puts a single wrong one right (`doubts` in `translate-text.js`).
- The model was taught from `tools/paragraphs.txt` how a paragraph should sound: joined sentences, endings such as پڇيائين، چيائين، ماڻس، پڻس، اٿم, and Sindhi words in place of Urdu and Hindi ones. To teach it more, add paragraphs or sentences there. The published model learned in six sittings of seven, four, five, three, four and three rounds while the sentences were still being written, and its table of Sindhi words was open only in the last four. A new run therefore gives a similar model, not the same one.
- The model's spelling follows Urdu in places. `translate-text.js` and the lists `spell`, `when` and `use` in `tools/translate.txt` put the repeated slips right. To correct another one, add a line there and run `tools/translate.py`.
- How good it was before it was taught: on 60 sentences of the FLORES test set, the smaller model scores 47.1 (chrF++) against 47.5 for the full one. The score compares with one human translation and does not say how many sentences are right. About 65 everyday sentences were read by Claude, an AI: most were understandable. Imagined conditions ("If I had known"), names that are not in the list and rare words are where it goes wrong most.

## The English checker

While somebody types, and when they tap Translate, a second model looks at each sentence and the page suggests what it would change. Nothing changes until "Use this" is tapped. It is a download of its own (39 MB), offered once the translator is there.

- `english.js` compares the model's sentence with the one that was typed. Only changes of words are shown: spaces, commas, numbers, names and British or American spelling stay as they are, and a suggestion is dropped when the model finds the original almost as likely.
- How good it is: of 60 typical learners' mistakes, written for this test by Claude, an AI, it put 49 right exactly as expected and six in another acceptable way. It left 104 of 108 correct sentences alone. It misses, among others, "Where he lives?" and "Can you borrow me your pen?".

## The photo reader

`photo.js` opens a photo and shows its paragraphs, `photo-worker.js` takes away the shadow of the hand, finds the print, straightens lines that lean, and lets Tesseract read it. The first photo downloads its files (3 MB); they are also fetched after the translator, so that photos work without internet. The photo itself is neither kept nor sent. On 1,065 words of 30 made-up photos (tilted, dark, small, blurred), 21 words were wrong, all of them in dark or blurred ones. On real photos from a public test set, sharp ones were read almost without mistakes and badly blurred ones poorly.

## What was changed in the Sindhi to English side

Words are found without their vowel marks, and different forms of a letter count as one. Entries whose English was torn off or only pointed elsewhere were dropped, as were words of abuse and meanings that are only about sex. Mewaram repeats much of the older dictionary, so a meaning that both give is shown once. An English word of our own list that the older dictionaries give too comes first. Apart from the few hundred words of the lessons, the entries were cleaned by rule and have not been read one by one.
