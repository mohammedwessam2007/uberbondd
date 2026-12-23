# APEX campaigns, read from the source

Read on 2026-12-23.

Read in part: the first lines of every exported function in the four modules and the campaign settings. The papers and tests were not read.
Tested: the three doctor scripts were run. They printed results and called no model.

## The short truth

**The experiment is fully prepared and was never run.** The campaign doctor says "prepared". The evidence doctor says "external evidence files required". So there is no result that says a cheaper setup is as good as the strongest model, and none that says it is not.

## The experiment

1. `prepareFreshApexCampaign` freezes the competing setups, the quality floor and the budget before any task exists. It refuses a plan that contains task answers.
2. `buildApexFqcCustodianRequest` writes a letter to an outside keeper who will hold the tasks.
3. `admitFreshCustodianManifest` accepts only fingerprints of the tasks, not the tasks.
4. `assessFreshCampaignRuntimeReadiness` asks for proof that each model exists and what it costs.
5. `compileSealedArchitectureTrial` scores answers by comparing fingerprints.
6. `evaluateSealedArchitectureTournament` may name a candidate to repeat. It never names a world winner.

`buildIdentityBlindPacket` hides which system wrote which answer from a model that judges.

## Numbers and rules worth knowing

- At least 40 fresh tasks in this campaign (the general default is 100).
- Allowed quality loss: 0. Average cost ceiling per task: 0.075 dollars.
- A tournament needs at least 3 public baselines.

## Watch out

- A compiled trial is trusted only inside the same running program (`validateCompiledSealedArchitectureTrial` keeps it in memory). Saved to a file and loaded again, it is refused. Run the whole tournament in one process.
- Answers are scored by exact fingerprint. That suits tasks with one right answer only.
- Nobody can prove from the code that the outside keeper is honest or independent. The code says so itself.

## What is worth keeping

The order: freeze the rules, then get tasks, then look. To use it cheaply, take real tasks you have not shown to any model, and write the pass rule first.

## If you want to change something

- Task count and budget: `config/apex-frontier-quality-compression-campaign.json`.
- Scoring: `src/apex-sealed-tournament.mjs`.
