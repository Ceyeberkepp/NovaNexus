package main

import (
 "context"
 "strings"
 "github.com/jackc/pgx/v5/pgxpool"
)

const ownerEmail = "admin@local.invalid"
func isOwnerEmail(email string) bool { return strings.EqualFold(strings.TrimSpace(email),ownerEmail) }
func validWorkspaceRole(role string) bool { return role=="Admin"||role=="Regular"||role=="Manager"||role=="Team Lead" }

func migrateRoleGroups(ctx context.Context,db *pgxpool.Pool) error {
 tx,err:=db.Begin(ctx);if err!=nil{return err};defer tx.Rollback(ctx)
 statements:=[]string{
  `ALTER TABLE users DROP CONSTRAINT IF EXISTS users_role_check, ADD CONSTRAINT users_role_check CHECK(role IN ('Admin','Regular','Manager','Team Lead'))`,
  `ALTER TABLE workspace_groups ADD COLUMN IF NOT EXISTS system_role TEXT CHECK(system_role IN ('Admin','Regular','Manager','Team Lead'))`,
  `ALTER TABLE workspace_groups ADD COLUMN IF NOT EXISTS members_view BOOLEAN NOT NULL DEFAULT TRUE, ADD COLUMN IF NOT EXISTS manager_manage_members BOOLEAN NOT NULL DEFAULT FALSE, ADD COLUMN IF NOT EXISTS lead_manage_members BOOLEAN NOT NULL DEFAULT FALSE`,
  `CREATE UNIQUE INDEX IF NOT EXISTS workspace_groups_system_role_unique ON workspace_groups(system_role) WHERE system_role IS NOT NULL`,
  `INSERT INTO workspace_groups(name,description,system_role)
    SELECT CASE WHEN EXISTS(SELECT 1 FROM workspace_groups g WHERE g.name=v.label AND g.system_role IS DISTINCT FROM v.role) THEN v.label||' (System role)' ELSE v.label END,v.description,v.role
    FROM (VALUES ('Admin','Admin','Full workspace administration'),('Regular','Regular User','Standard workspace access'),('Manager','Manager','Scoped group management when granted'),('Team Lead','Team Lead','Scoped team management when granted')) AS v(role,label,description)
    ON CONFLICT(system_role) WHERE system_role IS NOT NULL DO NOTHING`,
  `UPDATE users SET role='Admin',active=TRUE WHERE lower(email)='admin@local.invalid' AND (role<>'Admin' OR NOT active)`,
  `CREATE OR REPLACE FUNCTION nexus_protect_owner() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
    IF lower(OLD.email)='admin@local.invalid' THEN
     IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Protected owner account'; END IF;
     IF NEW.role<>'Admin' OR NOT NEW.active OR NEW.email IS DISTINCT FROM OLD.email OR NEW.username IS DISTINCT FROM OLD.username THEN RAISE EXCEPTION 'Protected owner account'; END IF;
    END IF;
    IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
   END $$`,
  `CREATE OR REPLACE TRIGGER nexus_protected_owner BEFORE UPDATE OR DELETE ON users FOR EACH ROW EXECUTE FUNCTION nexus_protect_owner()`,
  `CREATE OR REPLACE FUNCTION nexus_sync_role_group() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
     DELETE FROM group_members m USING workspace_groups g WHERE m.user_id=NEW.id AND m.group_id=g.id AND g.system_role IS NOT NULL AND (g.system_role<>NEW.role OR NOT NEW.active);
     IF NEW.active THEN INSERT INTO group_members(group_id,user_id) SELECT id,NEW.id FROM workspace_groups WHERE system_role=NEW.role ON CONFLICT DO NOTHING; END IF;
     RETURN NEW;
   END $$`,
  `CREATE OR REPLACE TRIGGER nexus_sync_role_groups AFTER INSERT OR UPDATE OF role,active ON users FOR EACH ROW EXECUTE FUNCTION nexus_sync_role_group()`,
  `DELETE FROM group_members m USING workspace_groups g,users u WHERE m.group_id=g.id AND m.user_id=u.id AND g.system_role IS NOT NULL AND (g.system_role<>u.role OR NOT u.active)`,
  `INSERT INTO group_members(group_id,user_id) SELECT g.id,u.id FROM workspace_groups g JOIN users u ON u.role=g.system_role AND u.active ON CONFLICT DO NOTHING`,
 }
 for _,sql:=range statements {if _,err=tx.Exec(ctx,sql);err!=nil{return err}}
 return tx.Commit(ctx)
}
