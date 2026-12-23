# Sovereign self-host stack, read from the source

Read on 2026-12-23. Read in full or nearly: the founder node and host install scripts, the compose file, the rehearsal script and receipt, the release request, the compute and bootstrap modules, and the `deploy` and `rollback` parts of `uberbondctl`. Read only in part: the institutional harness, the local worker, the root recovery, the other install and console scripts, and the signer and courier. The systemd units and tests were mostly not read. No script that installs anything was run.

## The short truth

The application runs on a plain Linux machine with Node and no database. I started `server.mjs` with an empty data folder and no outside settings. The health route answered, with a worker online and a JSON file as the store.

The full "sovereign" setup is different and much heavier. I found no record that it was ever installed anywhere. Nothing here shows it running on a phone.

## Three levels, from small to large

1. **Just the app.** `npm start`. Node 20 or newer, installed packages, a `data/` folder. Good for your own computer. Production mode refuses this and demands Postgres.
2. **A sealed runtime host.** `install-host.sh` plus `uberbondctl`. Needs Linux, root, Docker Compose and systemd. It runs four containers from images already on the machine and never downloads. A release is signed on another machine.
3. **A founder node.** `bootstrap-founder-node.sh` adds a local model and a console you can type into.

## What is missing before level 3 can run

The script stops without all of these:

- a Linux machine where you are root, with systemd;
- a clean git copy of this repository with `node_modules` already installed;
- a `llama-server` program and a model file in GGUF form, both supplied by you;
- for level 2 also: a second machine that holds the signing key, the Playwright and Postgres images loaded locally.

**Phone or iPad.** They cannot host it in this design. They can open the console in a browser. The script can bind the console to one private network address, or other scripts use Tailscale or WireGuard. Public addresses are refused.

## How a release moves

`uberbondctl pack` builds images with no network and signs them. The courier copies the signed folder. `deploy` checks checksum, signature, a rising sequence number and the image ids. It backs up the database, migrates and checks health. On failure it restores the backup and the old image. A rehearsal script kills containers and forces a failed release to prove this. It needs two good releases first.

## Numbers and rules worth knowing

- The web server binds to `127.0.0.1` by default. Outbound email is off and dry run is on in the generated settings.
- A systemd timer repairs the containers every 60 seconds.
- The generated settings start the app with `portable-server.mjs`, which adds PayPal routes around the normal server.
- `scripts/sovereign-self-host-doctor.mjs` reports "source complete, runtime unproven". I ran it. It reads files only.
- The bootstrap doctor, run here, reported the source as incomplete. The reason was that the working folder had uncommitted changes. No authoring service was installed.

## Watch out

- `ops/sovereign/bootstrap-founder-node.sh`: it starts an automatic loop that lets a local model propose code, a verifier check it and a promoter move local `main`. Read that before running it on a machine you care about.
- `src/sovereign-institutional-harness.mjs` and its hardening file are judges of records. They believe what the records say.
- `src/sovereign-revenue-runtime.mjs` "ready" means the parts were declared ready. It does not earn anything.
- The compose file passes `INFINITE_OPUS_CASH_ROUTE_MODE=OPENROUTER_ONLY`, so the sealed host is still expected to call an outside model service for that route when configured.

## If you want to change something

For your own use, stay at level 1 and copy `data/db.json` somewhere safe. To go further, first run level 2 on one spare Linux machine and complete the rehearsal. Only then is the word "self hosted" proven.
