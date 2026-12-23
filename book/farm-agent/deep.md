# Farm agent, read from the documents

Date read: 2026-12-22.

This chapter has no code. I searched the repo for the farm's names and found them only in config and index files, not in any program. Files read completely: `farm-agent/SYSTEM_DESIGN.md` (about 1,900 words), `farm-agent/FEATURES.md`, `farm-agent/research/05_live_model_lineup_2026-12-20.md`, `config/finish-lines/farm-agent.json`. Files read in part (first lines and the numbers I checked): research files 01, 02, 03, 04 and 06. Nothing here was tested, because there is nothing to run.

## The short truth

The design is long and careful, but it was written in one day (2026-12-20) from search-result snippets, not from the farm. The research files say this about themselves: "snippets only", "UNVERIFIED", "exact location UNVERIFIED". The design then builds on these numbers. The most important example is the speech-to-text choice. The design says Cohere Transcribe Arabic has the "only verified Egyptian score (WER 19.16)". File 06 says that figure is Cohere's own internal test. It also lists another Egyptian figure of 9.48 as a snippet, and says an unnamed top entry. So the choice of "ears" is a guess until you test the 10 real voice notes (step f3 in the finish line).

The finish line is much smaller than the design. The design has 5 phases and about 40 features. The finish line asks for one thing: the guard and one relative send voice notes for 14 days and the owner gets a correct evening summary. That is the right size. Build that and ignore the rest until it works.

## What happens step by step (as designed, not built)

1. A person sends a WhatsApp voice note to one business number.
2. A web service checks the Meta signature, saves the file to storage, and puts a job in a queue (a table in the database).
3. A speech-to-text job writes the words. A normalizer fixes farm words (tree names, landmarks, products).
4. A cheap model turns the text into a typed event: observation, task done, expense, trader offer, order, answer, command or story. If a detail is missing, the system asks one follow-up question.
5. Events go into the farm database. Rules (code, not a model) make decisions and alerts.
6. A composer writes a short message in the right style for each person, turns it to speech, and sends it.
7. Anything about money, selling or spraying goes to the owner for a yes or no. If nobody answers by the deadline, the safe default is to do nothing.

## Numbers and rules worth knowing

- Budget: hard cap $15 a month. Estimated running cost $5 to $18 (SYSTEM_DESIGN section 4). The model part is about $4 to $6 (file 05). Prices were seen on 2026-12-20 and the design says to check them again after 2027-01-01.
- Safety is code: the spray lock, the wait time before harvest, and money limits are fixed rules (section 0, law 3).
- Message limits: the owner's brief 30 to 60 seconds, the uncle's 25 seconds, the guard's commands 10 seconds or less.
- Model promotion path: shadow for 7 days, then 10 percent of traffic, then champion. A "farm exam" of 50 voice notes, 100 tree photos, 20 price articles and 30 decisions decides. None of these exam items exist yet.
- Five falsifiers are listed in section 7. The finish line adds a kill rule: fewer than 5 notes in the first week means change the channel first.

## Watch out

- Contradiction inside the design: section 3 cuts Claude Haiku 5.5 ("kept only as fallbacks"), then section 8 makes it the fact-checker. Section 3 also names Gemini Helium as the brain, while section 8 says decisions are made by code and models only phrase them. Treat section 8 as the newer view.
- The design says WhatsApp bans general-purpose bots since 2026-01-15. That comes from a search result in the research, not from Meta's page, as far as I could see. Check it before you rely on it.
- The farm's place is not confirmed. File 02 says the exact location of El-Adleya is UNVERIFIED, and gives a nearby district instead.
- Farm numbers such as spray doses, the 10 percent scale-insect limit, and the hot-water settings come from single trials. FEATURES.md marks them "to be confirmed with the extension office". Step f5 requires an agronomist to check every rule before any advice is turned on.
- Personal data: the design records people's voices. It notes Egypt's data law 151/2020 and tells everyone what is recorded. A lawyer should read the pre-sale terms (law 181/2018 is named).
- Three owner gates are real blockers: a business phone number and Meta setup, small spending approval, and farm facts only the family has.

## If you want to change something

Start with the finish line, not the design: ask who records and who receives the summary (f1), collect 10 real notes (f2), measure speech-to-text on them (f3), then build "voice note to typed record to one summary" and no spraying advice (f4). Update the design after the test, not before. Keep the Arabic FEATURES list as the owner-facing document, since it is written for the family.
