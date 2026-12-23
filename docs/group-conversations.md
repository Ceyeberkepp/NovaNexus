# Sidebar Groups and Admin Groups are independent

**Groups** in the Workspace sidebar is the private collaboration area. Any initialized account can create a collaboration group. Its creator is the group owner and can add or remove active users. Members can leave. The owner can transfer ownership to an active existing member after confirming the change. The former owner remains a regular group member and may leave; only the new owner can manage members. Transfers never grant or change workspace RBAC privileges.

Membership and messages use dedicated PostgreSQL tables (`collaboration_groups`, `collaboration_group_members`, `collaboration_group_messages`). A workspace Admin has no implicit access: they must be added like anybody else. Conversations open with the latest 100 messages and members can load earlier pages; polling uses forward cursors to catch up without skipping messages. Removing a member revokes subsequent reads and sends. Text message retry is idempotent.

**Admin → Groups** remains the pre-existing security and role administration interface. Its memberships and permissions are not changed, copied or used to authorize collaboration. No RBAC migration or destructive conversion of prior data is performed.

Group unread counts are persisted per membership; your own sends are excluded, new members begin at the current history position, and opening a visible conversation at the latest message advances the cursor. Removing a member deletes their cursor. No read-status access is provided to unrelated groups.

Group owners can change group details or permanently delete the group, including its messages and membership cursors, after confirming its exact current name. Private groups support files up to 10 MB. Attachments are stored atomically with messages, can be retried with the same reference, and downloads require current group membership. Large resumable group transfers remain pending. The CI integration checks independent memberships, persistence and authorization. Media configuration is unchanged.

