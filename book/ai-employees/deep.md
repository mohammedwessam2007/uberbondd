# AI employees and Avengers: deep page

Written on 23 December 2026. Read completely (comment lines skipped): `ghost-agent.mjs`, `avengers-arsenal-tick.mjs`. Read in part (main functions or key lines): the four `ai-employee` files and the five `avengers` files, and the two settings files.

## The short truth

The "AI employees" are job descriptions, not workers. A role is a checked record: what the worker may do, its ceilings, when it must stop. No role runs by itself and no role contains a model. The list of models in `config/avengers-arsenal.json` is **empty**, so no squad can be staffed as the repository stands.

## What happens, step by step

Roles:

1. `compileEmployeeRoleContract` checks a job description. There are 19 allowed role names, for example "evidence critic", "partner scout" and "deployment verifier".
2. `bindRoleToTask` attaches it to a task. A role can never widen the task.
3. The mesh worker calls `validateRoleBoundExecution` before it calls a model, and by default refuses a task with no role.
4. The answer is stamped with the same role. A claim of another role is refused at `validateEmployeeRoleRelayResultAdmission`.

The only place I found that creates a role automatically is the mesh's `compileAutonomyEmployeeRole`. It makes three of them: critic, tester and gap analyst, each with a budget of zero cents.

Avengers:

1. `npm run avengers:doctor` records which models and tools can be called.
2. `npm run avengers:plan` assigns them to the steps of the mission in `config/avengers-mission.json` (research, build, review, decide).
3. `npm run avengers:tick` runs the plan. `--dry-run` only prints it.

I ran the dry run: it stopped with "plan artifact not generated". I also built the readiness list in memory: zero models, and only method or skill entries count as callable tools.

A "ghost agent" is different. It is a fixed, already certified rule that waits for one kind of event and answers without any model. Only the Infinite Opus runtime imports it.

## Numbers and rules worth knowing

- A mission must be local preparation or nothing. Outside consequences are refused.
- Default ceilings for the tick: 2,000 tokens and 100 cents for each step.
- A model needs a price, usage rights, approval and benchmark numbers in its entry.
- A secret written inside a model or tool entry is refused.

## Can it spend money or contact people?

It contacts nobody. It could spend on a model only after someone adds a model entry, sets it enabled and approved, allows its use, and supplies the key in a setting. The 100 cents is a ceiling for each step, not for the whole mission.

## What starts by itself

Nothing. No workflow or service file mentions the Avengers commands.

## Watch out

- A green test here means fake workers behaved. It does not mean a team of models exists.
- The role system protects the label on a result. It does not prove the work is good, or which model really produced it.
- `probeAvengerProfile` can send a real test question to a model when `--probe-inference` is used and the entry is approved.

## If you want to change something

- To add a model, supply an entry through `AVENGERS_MODEL_PROFILES_JSON` or a protected local file. Do not write keys into the repository.
- To add a role name, edit the list in `ai-employee-role-contract.mjs`.
- For everyday work, the agent files under `.claude/agents` are the easier way, as the chapter overview says.
