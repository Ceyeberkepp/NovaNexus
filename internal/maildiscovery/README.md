# SMTP/IMAP discovery groundwork

NovaNexus' existing verified-TLS sender is `internal/smtptransport`. This
branch introduces a dependency-free `internal/maildiscovery` package only.
There is no verified NovaNexus mail-configuration UI, persisted mail-account
model, or IMAP transport to wire in on the inspected main revision. Do not
describe this branch as a functioning account setup flow.

Use `Discover(ctx, nil, emailOrDomain)` from an authenticated, authorized
mail settings action. The result is the Cyverax review-only discovery format
v1. The four standard SRV queries send only the normalized email domain
(RFC 6186 and RFC 8314), never the mailbox name or secrets. Missing DNS
records and temporary DNS failures are distinguished; disabled services
are explicit. No MX inference, mail-port scan, HTTP fetch, authentication,
connection, configuration save, or fallback to plaintext is performed.
Manual configuration remains possible when no candidates are found.
Unicode domain labels must be converted to validated IDNA A-labels by
the caller before discovery.

Exact consumer domains can use documented provider settings:
- Google: https://developers.google.com/workspace/gmail/imap/imap-smtp
  and https://support.google.com/mail/answer/7126229
- Microsoft: https://support.microsoft.com/en-us/outlook/pop-imap-and-smtp-settings-for-outlook-com

Next integration steps:
1. Add the owner/admin-authorized settings action and rate-limit discovery.
   Display endpoint, security, source, authentication requirements, and
   unavailable/disabled state. Require explicit review, never auto-save.
2. Map SMTP security `tls` to existing transport mode `implicit` and
   `starttls` to `starttls`, after approval. Keep certificate verification.
3. Bind each secret to its protocol, canonical host, port, security mode,
   username AND account ownership / credential type. Use
   `SameCredentialBinding` as the endpoint/username comparison; on any
   mismatch or unknown ownership/type reset the draft secret and require
   explicit re-entry. Discovery must never use existing credentials.
4. Existing Go sender uses SMTP PLAIN only over verified TLS; OAuth
   (required for Outlook consumer settings) and IMAP connections need
   separate implementation, authorization, and verification. Do not
   claim OAuth readiness or test a provider's live endpoint in discovery.
5. Run `go test ./internal/maildiscovery ./internal/smtptransport` locally
   with the repository's Go toolchain; tests use an injected DNS resolver,
   no external DNS credentials or mail connections for discovery.
