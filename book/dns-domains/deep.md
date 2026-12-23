# DNS, domains and fleet: how they really work

Written on 23 December 2026 after reading the source. Read in full: the DNS check, circuit breaker, domain gate, MailHub, control centre, fleet list, DNS observatory, reserved names, UberDNS plan and GoDaddy adapter, the publish, observe and purpose scripts, UberFleet, egress pool, relay, egress topology, substrate planner, blind tunnel. Read in part: the two registries (event makers and the state calculation), the domain jobs in `job-handlers.mjs`, `pipeline.mjs`. Not read: `domain-purpose-plan.mjs`. [Back to the chapter](README.md).

## The short truth

- **With default settings, the normal send gate cannot pass for any mailbox.** The gate is on unless `DOMAIN_MAILBOX_GATE_REQUIRED=false`, and it applies to Gmail too (`pipeline.mjs` line 532). It needs "owner authorised outreach for this domain" and "mailbox authenticated". The two functions that record these facts, `recordOutreachAuthorized` and `recordMailboxAuthentication`, are called by no screen, route, job or script. Only tests call them.
- **Nothing changes DNS by itself.** There is one write path: `scripts/uberdoso-dns-publish.mjs` with `--apply --owner-authorized`, a GoDaddy token and a report from a running mail server. Without `--apply` it only prints.
- **At the last saved look (25 September 2026), none of the 30 domains had mail set up.** All had GoDaddy name servers and the default GoDaddy DMARC record; 28 showed a parking page. This is a dated file in `artifacts/outreach/`, not a check made now.

## What happens, step by step

1. A domain or mailbox is registered as an event in the audit log. State is calculated from the events each time.
2. `verifySendingDomainDns` asks public DNS for MX, SPF, DKIM and DMARC and records GREEN, YELLOW, RED or BLOCKED.
3. Warm-up state comes from a provider or from UberWarm2.
4. Only then can you authorise the domain (the step with no button).
5. Before each send, the domain gate reads all this. It can refuse or ask for review. Passing is named "not blocked", not "allowed".

## Numbers and rules worth knowing

- DNS proof older than 24 hours makes the domain "uncertain". Warm-up minimum is 14 days.
- The circuit breaker pauses above 5% bounces or 0.1% complaints.
- Reserved names such as `example.com` and `.test` are refused as sending domains.
- The GoDaddy adapter reads every zone first. If any record would overwrite or double something live, it writes nothing. It replaces a TXT record only with one of the same kind.
- UberFleet stores SMTP passwords encrypted and picks the least used mailbox.
- The egress pool refuses to rotate around blocks or CAPTCHAs.
- Tests run today: 115 passed, 0 failed (eight domain, DNS and fleet test files).

## Watch out

- Besides the two facts above, nothing records bounces, complaints or "resume" in the registry (`recordMailboxSignal`, `recordMailboxResume`, `recordDomainResume` have no caller). So the breaker's bounce rate stays zero there, and a paused mailbox stays paused.
- The domain register jobs exist, but no screen or route queues them. Only the two main domains are registered automatically, by the UberDoso job.
- An empty DKIM key (`p=`) is judged GREEN by the DNS check. Tested with a fake resolver. That form means the key was withdrawn.
- UberFleet's send function refuses messages from the normal pipeline; see [UberMail and UberDoso](../ubermail-uberdoso/deep.md).
- A comment in `scripts/domain-purpose-plan.mjs` says no DNS write path exists in the repository. The GoDaddy adapter is one.
- MailHub, relay, egress topology and substrate are planners. They send nothing; some have no caller at all.

## If you want to change something

- To unblock sending: add an owner-only route that records mailbox authentication from a real check and your domain authorisation. Turning the gate off also works, but removes the protection.
- Expected DNS records: `uberdoso-kernel.mjs` and `uberdns-control-plane.mjs`.
- The list of owned domains: `outreach-domain-fleet.mjs`. Check renewal dates at GoDaddy.
