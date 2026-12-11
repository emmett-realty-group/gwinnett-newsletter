# Newsletter delivery reliability — December 11, 2026

Actions run 47974480665 stopped with CONTENT_INCOMPLETE because no verified upcoming event was available. Job 147168383062 logged SMTP success for a Needs Attention notice at 02:53:57Z. No newsletter attachment was sent. That notice is recorded in the ledger to prevent replay.

Sunday prepares content and Monday emails only Danny. Wednesday audience delivery remains manual in Keller Williams Command. This change does not certify an audience provider or suppression lists. The unsafe legacy client sender now exits before accessing credentials.

Every real email claims a durable ledger entry before SMTP. Actions uses conditional GitHub Contents API creation; local runs use exclusive files. Workflows share a concurrency group. Missing credentials, storage outages, or missing claim receipts prevent sending.

CLAIMED means delivery may have been attempted. Claims never expire automatically. SMTP_ACCEPTED means server acceptance, not inbox delivery. Reconcile uncertain delivery against provider logs before changing a claim. Never blindly delete claims or replay failed runs. Local and cloud sending must not run in parallel: local files are not a cross-machine lock.

Newsletter content fingerprints prevent identical force-resends; an additional issue claim blocks ordinary repeat sends. Failure and Sunday notices are limited to one per issue/mode. Dry runs neither claim nor send. Existing delivery state remains honored. Failed Monday and Sunday runs now preserve diagnostic reports.

Added The Light Park official event at https://www.thelightpark.com/location/walk-thru/lawrenceville . Checked December 11: HTTP 200, event name and actual date matched the production verifier. It has not been marked used or approved. January issues still need more events.

Validation: 25 offline delivery, pipeline and schedule tests; 18 approval tests; live event verification. No real emails, approvals, or image-generation jobs were triggered.
