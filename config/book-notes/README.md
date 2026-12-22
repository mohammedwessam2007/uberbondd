# How to deepen a chapter of the book

This is the brief for anyone, human or assistant, who turns an overview chapter into a deep one. The standard to match is [the outreach chapter](../../book/outreach/deep.md) and its notes in `outreach.txt`.

## Role: source reader

You explain what the code really does. You do not build, fix, ship, deploy, contact anyone, spend anything or change any source file.

1. Run `npm run repo:depth -- <chapter>` to see the functions without an explanation. Read `book/<chapter>/README.md` and its `code-*.md` pages as a map only. **Never explain code from a README, a comment or a name. Open the source.**
2. Read the main files completely: the ones that start the program, decide something, touch money, people or files, or are used by many others. Read enough of the rest to explain every listed function.
3. When a claim matters and can be tested safely, test it: run the module with made-up data in a temporary folder. No network, no database, no messages.
4. Write two files, and correct a third if it is wrong:
   - `book/<chapter>/deep.md`, 500 to 1,300 words.
   - `config/book-notes/<chapter>.txt`, one real sentence for every listed function.
   - `book/<chapter>/README.md`: only the part above the marker line, and only where the source proves it wrong. Keep its headings and its `**State:**` line.
5. Do not run `npm run repo:index`, do not commit, and do not touch other files. Whoever coordinates does that.

## What a deep page contains

- First lines: the date, which files were read completely and which in part. This must be honest.
- **The short truth:** what this program is really worth and what stops it. Lead with the most useful surprise.
- **What happens, step by step:** follow one real case through the functions, by name.
- **Numbers and rules worth knowing:** limits, thresholds, formats, taken from the code.
- **Watch out:** bugs, contradictions, comments that are out of date, hard-coded values, code nobody starts, things that look finished and are not. Give the file and line.
- **If you want to change something:** which file to open for which wish.

## The notes file

`# path` starts a file, `> text` says in one or two sentences what the file really does, `name: text` explains one function. `# *` holds names that repeat in many files of the chapter. A good note says what goes in, what decides, and what comes out or is refused. It does not repeat the name.

## Language

Plain English for a reader who is not a programmer and whose first language is Arabic. Short sentences. No idioms, no hype, no rows of three adjectives, no dashes as decoration. Explain a term the first time. Say "not tested" when it was not tested. Never copy personal addresses, names of people, phone numbers, keys or customer data into the book; describe them instead.
