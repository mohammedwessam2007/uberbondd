# The book, the index and the search, read from the source

Read on 2026-12-23.

Read in part: the listed functions of the five scripts (long lines cut) and the finish-line section of the chapter page. The tests were not run.
Tested: one search (under 2 seconds) and one made-up input for the symbol reader. `repo:index` was not run.

## The short truth

**The explanations come from the code, so read them as a map, not as proof.** One limit found: the symbol lists only see an `export` that starts a line. On the made-up line `export const A=1,B=2;export function f(){}` it found only `A`. Several source files here are written as very long lines, so some functions can be missing from the lookup tables. `npm run repo:find` also searches file text, so use it when a name is not in a table.

## What happens

1. `repository-index.mjs` collects the files and adds hand-written facts about them (`loadSemantics`).
2. `repository-book-code.mjs` reads each function; `repository-book.mjs` builds the chapters. A hand-written sentence from `config/book-notes/` replaces the guessed one (`applyNote`).
3. `repository-index-specialized.mjs` writes the lookup tables.
4. `repository-index-branches.mjs` lists work that exists only on other branches. It refuses a shallow copy, because the list would be wrong.
5. `repository-find.mjs` searches all of it from one command.

## Numbers and rules worth knowing

- Frozen old records rank lower in search (weight 0.3).
- The finish list asks to keep source files where they are: about 3,000 import paths depend on their places.

## Watch out

- The counts of open pull requests, issues and failing tests in the finish list are from its own date. Check them before acting.
- Generated pages must not be edited by hand below the marker line.

## What is worth keeping

Small front pages with sizes shown, one command to search everything, and finish lines that name who must act.

## If you want to change something

- A chapter's facts: its `README.md` above the marker, its `deep.md`, and `config/book-notes/`.
- Remaining steps: `config/finish-lines/`. Then run `npm run repo:index`.
