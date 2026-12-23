# Workspace Apps: phase one

This is a collaboration application catalog, not a package manager. Workspace Apps exposes only actual built-in views and administrator-configured HTTPS links. The catalog does not fabricate ratings, marketplace entries, integrations or installed packages.

- Open **Apps** from desktop navigation or the mobile Home → More menu.
- Search the catalog and filter by category. Add an available app to **Added by me**, then pin it to desktop navigation or the mobile More menu. Add/remove, pin/unpin are persisted per signed-in account in PostgreSQL.
- Built-in apps launch actual Workspace views; they remain accessible independently of personal catalog selection. AI Assistant is listed only while the existing workspace AI policy is enabled.
- Administrators can create an organization link, then separately approve it. Unapproved links are visible only in the management section. Revocation removes all saved personal selections for the link; reapproval requires members to add it again. Catalog state refreshes on focus and every 20 seconds.
- External links are HTTPS only, open a new browser tab without opener/referrer, and are not fetched or embedded by the Nexus server. Do not include secrets or tokens in URLs. Approval governs Nexus discovery/shortcuts only, not access rights of the external service itself.
- API actions use existing workspace account authentication, role checks and audit events. No media service configuration is altered.

Remaining issue #37 work: app manifests with signed publisher trust, real connector credentials and granular OAuth scopes, per-context chat/group/meeting app tabs and permissions, permission requests, update lifecycle and LightNAS Files (#36). External links are not claimed to be fully integrated applications. Live browser/device acceptance remains required.
