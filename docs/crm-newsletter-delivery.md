# Around Gwinnett automatic CRM delivery

Effective December 11, 2026. This supersedes older Command handoff instructions.

Sunday prepares the issue. Monday verifies the content and prepares an approval link through an HMAC-authenticated Netlify endpoint. The review email goes only to Danny. Approval links and raw tokens are not written to reports, committed state or logs. The approval preview shows the exact saved HTML, requires an intentional same-origin POST, and uses a conditional storage version so a stale tab cannot approve changed content.

Only new explicit approvals made after activation opt into automatic delivery. Old approvals and historical issues are not replayed. Approval saves the immutable issue hash, then requests an idempotent CRM enqueue. The scheduled worker retries interrupted handoffs and drains approved delivery jobs once per minute. No Cmd upload or Wednesday manual schedule is required.

## Audience and permissions

Danny selected all active CRM contacts with email permission. The current sender is the broker's connected danny@ergga.com mailbox. The CRM requires matching owner/contact/email permission with allowed=1, Active status and a valid email. Any suppression or do-not-email restriction on a duplicate contact wins. Duplicate email addresses receive only one copy per issue. The recipient list is fixed at approval; status, email and permission are checked again before sending. New permissions added later apply to future issues, not a previously approved snapshot.

Initial live status: enabled; sender connected; business mailing address configured; zero eligible contacts and zero queued issues. Existing email addresses and historic campaign sends do not create permission. Do not bulk-grant permission to resolve an empty audience without the broker's separate instruction and supporting permission record.

## Delivery and opt-out

HTML delivery adds the brokerage mailing address and a recipient-specific unsubscribe link. A GET displays the unsubscribe form; a POST saves a global CRM email suppression. RFC 8058 one-click POST is supported. Suppression is checked again before later delivery; it also applies to CRM campaigns using the common suppression table.

Jobs have a unique issue/email key and conditional claim. Accepted means Gmail returned a message ID, not inbox delivery. Interrupted or ambiguous requests remain uncertain and must be reconciled against Gmail Sent; no automatic resend. Clear rejections remain blocked. The worker runs small batches and a rolling limit of 400 newsletter attempts per 24 hours; it does not raise provider limits or change other campaigns. Very old pending work should be reviewed before resuming. Pause/resume and aggregate progress are available in CRM Campaigns → Around Gwinnett.

## Security and operations

The public signing portal only forwards the exact newsletter bridge and unsubscribe routes. The private CRM validates a dedicated HMAC, timestamp and payload; no contact-list endpoints are public. Secrets are native production environment values. The Sites service token remains in the existing private relay and is not copied into newsletter source. Missing authorization, storage, active broker, mailbox or mailing address prevents delivery.

Production components: new ERG CRM (private), ERG Secure Signing relay (public allowlisted routes only), gwinnett-newsletter-approval Netlify site (three functions, preserving all existing static files). GitHub Monday/Sunday workflows remain schedule/manual only; pushes do not send emails.

Validation: offline source tests for verification, schedule gates, durable review claims and approval/handoff; compiled Netlify invalid-request smoke checks; actual compiled CRM integration with mocked Gmail tests permission/status/owner/duplicate filters, concurrent approval, revoked permission, HTML/footer MIME, scanner-safe unsubscribe, provider uncertainty and no retries. Existing messaging and agreement delivery regressions pass. No real approval, newsletter draft, contact email, subscription change or permission grant was created as a test.


## Schedule confirmed December 13, 2026
Prepare Sunday at approximately 11:30 PM America/New_York. Email Danny Monday at 8:00 AM Eastern for approval or requested changes. GitHub may queue scheduled jobs, so these are scheduled trigger times rather than guaranteed inbox arrival times. Both UTC offsets are gated against Eastern weekday, hour and minute. Only explicit approval of the saved content queues delivery to active Around Gwinnett campaign/SmartPlan enrollments; current permission and opt-out checks still apply. Contacts without an active enrollment do not receive it.
