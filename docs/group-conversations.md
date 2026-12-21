# Sidebar Groups and Admin Groups are independent

**Groups** in the Workspace sidebar is the private collaboration area. Any initialized account can create a collaboration group. Its creator is the group owner and can add or remove active users. Members can leave; the owner cannot leave until a future ownership-transfer feature is implemented.

Membership and messages use dedicated PostgreSQL tables (`collaboration_groups`, `collaboration_group_members`, `collaboration_group_messages`). A workspace Admin has no implicit access: they must be added like anybody else. New members can read the latest 100 messages; removing a member revokes subsequent reads and sends. Text message retry is idempotent.

**Admin → Groups** remains the pre-existing security and role administration interface. Its memberships and permissions are not changed, copied or used to authorize collaboration. No RBAC migration or destructive conversion of prior data is performed.

Group attachments, unread badges, ownership transfer, group deletion, and history pagination are still pending. The CI integration checks independent memberships, persistence and authorization. Media configuration is unchanged.
