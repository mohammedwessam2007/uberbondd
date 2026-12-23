# UberCel, UberCloud and UberOcean, read from the source

Read on 2026-12-23. Read in full or nearly: `uberstatic.mjs`, its server and command line, the deployment plan, doctor, health and Linux adapter files, the cloud, ocean and Contabo modules, and the `ubercel-*` scripts. Long lines were cut in the reading tool, so a few line ends were not seen. The install and rollback shell scripts and the tests were not read.

## The short truth

This chapter is mostly checklists. A module takes records you give it and says whether a plan is allowed. Two things really act. `uberstatic` publishes and serves files on your own machine. `ubercel-deploy.mjs` can install a service on a Linux host, if you give it a plan and a permission file. Nothing here runs on a schedule.

## What happens, step by step

1. **Choose hosts.** UberOcean takes observed hosts. An observation older than 15 minutes is refused. By default only hosts with no monthly cost pass.
2. **Plan.** UberCel needs a release with four exact hashes, a flag saying the signature was checked, a health contract and a rollback procedure. UberCloud asks for a spare at another provider in another failure area.
3. **Permit.** A JSON file names the plan hash, the commit, the adapters and a time window.
4. **Act.** The operator writes a claim file first, so one permission works once per control folder. It runs the UberLit installer, probes `https://127.0.0.1:32443/api/health`, and rolls back if the probe fails.

## Can a permission be made by hand?

Yes. The permission is plain JSON with a role written as `FOUNDER` or `AUTHORIZED_PROMOTER`. There is no signature. Anyone who can run the script on that host can write one. The same is true of the Contabo spending permission. The `signatureVerified` flag is also only a value in the input.

The protection is who has access to the machine, not the file.

## UberStatic: two problems, both tested

I built two small deployments in a temporary folder and served them.

- **Rollback removes the password.** Both versions were protected. After `rollback`, the site answered without a password. `rollbackUberStaticDeployment` calls activate with no password (`src/uberstatic.mjs`). Running `activate` without `--password-env` does the same.
- **Protected files may be cached by others.** A file behind the password was sent with `cache-control: public, max-age=31536000, immutable` (`src/uberstatic-runtime.mjs`). A shared cache may keep it and show it without the password. Only `index.html` avoids this header.

The health route answers without a password. That is normal.

## Contabo

A script can read whether four Contabo settings exist and, if they do, list images and keys. The buying function and the client that can create a server exist, but I found no script, route or workflow that calls them. `uberdoso-status.mjs` only checks that the planning function is there.

## The health answer today

`npm run ubercel:doctor` said `UNKNOWN__EVIDENCE_STALE`. The saved signals include two Vercel build statuses. The doctor gives a provider badge no weight, so a red badge does not mean the service is down.

## Watch out

- The Linux adapter probes health without checking the certificate. The probe goes to the same machine.
- `ubercel-economic-deploy.mjs` may run `ops/sovereign/bootstrap-economic-founder-node.sh`, which installs services as root.
- The substrate "plans" check that references are written down, not that they are true.

## If you want to change something

If you use `uberstatic` for anything private, fix the two password problems first. Keep the old password policy on rollback, and send `private, no-store` for protected sites. The rest needs a real host before any change is worth making.
