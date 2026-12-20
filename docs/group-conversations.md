# Workspace group conversations

Group text chat is separate from direct messages. It uses the existing authenticated workspace identity and stores messages in PostgreSQL.

- Open **Groups → Group Conversations**.
- An administrator may enable text chat for a custom group with roster visibility enabled. System-role groups are excluded.
- Only current members of the enabled group can read or send messages; administrator access alone does not grant conversation access.
- Disabling chat or hiding the roster blocks subsequent messages and reads. Restoring the roster does not re-enable chat automatically.
- Current members can read the most recent 100 stored messages, including messages sent before they joined. Removing a member revokes further server access; disabling chat retains history, while deleting the group deletes its conversation.
- Text only. Attachments, history pagination, group-specific unread indicators, moderation, message retention policies and real-device validation remain separate work.

The new CI smoke test creates a temporary group and validates real database persistence, message retry idempotency, role checks, membership revocation, roster visibility and default-disabled policy. No media settings are modified.
