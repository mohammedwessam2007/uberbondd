# Skills, plugins and Task Observer: a closer look

Date read: 2026-12-23. Read completely: the UberSkills core, two sample wrappers, the registry and its doctor script, the install plan and script, the security header checker, the substitutes file, the log migration script and the external capability doctor. Read partly: the hook script and the lines of the skill files that install something. The other wrappers were judged from their listing; they follow the same pattern. Most skill texts and the agent files were not read.

## The short truth

There are two different things here with similar names.

1. Skills in `.claude/skills/` are written procedures. Claude Code loads them. There are 20 folders.
2. UberSkills in `src/` are checked forms around one action, such as "send an authorized email". They contain no code that sends, crawls or queries. A caller must pass in a function that does the work. Only tests and one doctor script use them.

So the UberSkills layer installs nothing and runs nothing by itself.

## What happens, step by step

For an UberSkill:

1. A caller names an action and a data class (for example public or customer-authorized).
2. It offers adapters: descriptions of who could do the work, with evidence and a date. An adapter that claims authority or carries a key is refused.
3. A message action also needs authority with consent, suppression and recipient references and a future expiry.
4. The result is a plan with a hash. Execution calls the caller's function and writes a receipt if the effect class matches.

The references are text. The code checks that they exist, not that they are true.

## What runs without being asked

`.claude/settings.json` runs `scripts/ubermind-hook.mjs` on every prompt and at every stop. It does nothing unless a vault file exists in the home folder and either an `ACTIVE` file exists or the prompt starts with `um:`. When active, it adds instructions to the prompt and can make the assistant revise an answer twice. This container has no vault.

## Installing outside tools

`artifacts/external-skill-plugin-registry.json` lists 11 outside tools with rules. `npm run capabilities:doctor` only looks whether their commands exist. `npm run capabilities:bootstrap:apply` installs packages for five of them. Some skill texts also tell the assistant to install things, for example `npx skills add`. Those commands run only if an assistant or a person runs them.

## Numbers and rules worth knowing

- 23 action wrappers have their own file.
- The built-in compression accepts up to 8 MB. Its output is base64 text, so it does not make a prompt shorter for a model. It is not a replacement for Headroom's purpose.
- The observer stores notes in `skill-observations/`.

## Watch out

- `src/owned-target-security-verifier.mjs`: ownership is what the caller says. In a test with a fake network, a made-up outside address labelled `OWNED_TEST` got three requests. They are read-only, but only use it on sites you own.
- `tests/ubermind-ultralean-skill.test.mjs:22` expects 18 imports in `CLAUDE.md`; there are 25. It was the only failure among the 75 tests I ran that read skill files.

## If you want to change something

Add a skill as a folder with `SKILL.md`. Before adding an UberSkill wrapper, ask who will call it; today nothing does. To fix the failing test, decide whether the number of imports or the test is right.
