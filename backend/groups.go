package main

import (
 "net/http"
 "strconv"
 "strings"
)

func (s *Server) adminGroupsAPI(w http.ResponseWriter,r *http.Request){
 actor,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 isAdmin:=actor.Role=="Admin"
 if r.Method=="GET"{
  rows,e:=s.db.Query(r.Context(),`SELECT g.id,g.name,g.description,COALESCE(g.system_role,''),g.members_view,g.manager_manage_members,g.lead_manage_members,CASE WHEN $2 OR g.members_view THEN COALESCE(array_agg(m.user_id) FILTER(WHERE m.user_id IS NOT NULL),'{}'::bigint[]) ELSE '{}'::bigint[] END FROM workspace_groups g LEFT JOIN group_members m ON m.group_id=g.id WHERE $2 OR EXISTS(SELECT 1 FROM group_members own WHERE own.group_id=g.id AND own.user_id=$1) GROUP BY g.id ORDER BY g.name LIMIT 250`,actor.ID,isAdmin)
  if e!=nil{fail(w,500,"Groups unavailable");return}
  defer rows.Close()
  groups:=make([]map[string]any,0)
  for rows.Next(){var id int64;var name,description,systemRole string;var members []int64;var view,manager,lead bool
   if rows.Scan(&id,&name,&description,&systemRole,&view,&manager,&lead,&members)!=nil{fail(w,500,"Groups unavailable");return}
   groups=append(groups,map[string]any{"id":id,"name":name,"description":description,"members":members,"system_role":systemRole,"members_view":view,"manager_manage_members":manager,"lead_manage_members":lead})
  }
  if rows.Err()!=nil{fail(w,500,"Groups unavailable");return}
  respond(w,200,map[string]any{"groups":groups});return
 }
 var c struct{Name,Description string;GroupID,UserID int64;Action string;MembersView,ManagerManageMembers,LeadManageMembers *bool}
 if r.Method!="POST"&&r.Method!="PATCH"&&r.Method!="DELETE"{fail(w,405,"Method not allowed");return}
 if asJSON(r,&c)!=nil{fail(w,400,"Invalid group request");return}
 if c.GroupID>0{
  var systemRole string
  if e:=s.db.QueryRow(r.Context(),"SELECT COALESCE(system_role,'') FROM workspace_groups WHERE id=$1",c.GroupID).Scan(&systemRole);e!=nil{fail(w,404,"Group not found");return}
  if systemRole!=""{fail(w,403,"System role group membership is managed from Users");return}
 }
 if !isAdmin {
  if r.Method!="PATCH"||c.GroupID<=0||c.UserID<=0||c.Action!="add_member"&&c.Action!="remove_member"{fail(w,403,"Administrator required");return}
  // Permissions are scoped to a custom group and cannot elevate account roles.
  // Managers or team leads can manage active regular members only when granted.
  var sql string
  if c.Action=="add_member"{sql=`INSERT INTO group_members(group_id,user_id) SELECT g.id,u.id FROM workspace_groups g JOIN group_members own ON own.group_id=g.id AND own.user_id=$3 JOIN users a ON a.id=own.user_id AND a.active JOIN users u ON u.id=$2 AND u.active AND u.role='Regular' WHERE g.id=$1 AND g.system_role IS NULL AND ((a.role='Manager' AND g.manager_manage_members) OR (a.role='Team Lead' AND g.lead_manage_members)) ON CONFLICT DO NOTHING`}else{sql=`DELETE FROM group_members m USING workspace_groups g,group_members own,users a,users u WHERE m.group_id=$1 AND m.user_id=$2 AND g.id=m.group_id AND g.system_role IS NULL AND own.group_id=g.id AND own.user_id=$3 AND a.id=own.user_id AND a.active AND u.id=m.user_id AND u.role='Regular' AND ((a.role='Manager' AND g.manager_manage_members) OR (a.role='Team Lead' AND g.lead_manage_members))`}
  result,e:=s.db.Exec(r.Context(),sql,c.GroupID,c.UserID,actor.ID);if e!=nil{fail(w,500,"Group change failed");return}
  if result.RowsAffected()==0{fail(w,403,"Permission denied or no change");return}
  s.audit(r,actor.ID,"group."+c.Action,strconv.FormatInt(c.GroupID,10));respond(w,200,map[string]any{"ok":true});return
 }
 if c.Action=="permissions"{
  if r.Method!="PATCH"||c.GroupID<=0||c.MembersView==nil||c.ManagerManageMembers==nil||c.LeadManageMembers==nil{fail(w,400,"All permission fields required");return}
  result,e:=s.db.Exec(r.Context(),"UPDATE workspace_groups SET members_view=$2,manager_manage_members=$3,lead_manage_members=$4,group_chat_enabled=CASE WHEN $2 THEN group_chat_enabled ELSE FALSE END WHERE id=$1 AND system_role IS NULL",c.GroupID,*c.MembersView,*c.ManagerManageMembers,*c.LeadManageMembers)
  if e!=nil||result.RowsAffected()!=1{fail(w,400,"Permission update failed");return}
  s.audit(r,actor.ID,"group.permissions",strconv.FormatInt(c.GroupID,10));respond(w,200,map[string]any{"ok":true});return
 }
 c.Name=strings.TrimSpace(c.Name);c.Description=strings.TrimSpace(c.Description)
 if len(c.Description)>500{fail(w,400,"Description must not exceed 500 characters");return}
 if c.Action=="add_member"||c.Action=="remove_member" {
  if r.Method!="PATCH"||c.GroupID<=0||c.UserID<=0{fail(w,400,"Group and user required");return}
  var e error
  if c.Action=="add_member" {
   _,e=s.db.Exec(r.Context(),"INSERT INTO group_members(group_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING",c.GroupID,c.UserID)
  }else{
   _,e=s.db.Exec(r.Context(),"DELETE FROM group_members WHERE group_id=$1 AND user_id=$2",c.GroupID,c.UserID)
  }
  if e!=nil{fail(w,400,"Group member update failed");return}
  s.audit(r,actor.ID,"group."+c.Action,strconv.FormatInt(c.GroupID,10))
  respond(w,200,map[string]any{"ok":true});return
 }
 if r.Method=="POST"{
  if len(c.Name)<2||len(c.Name)>100{fail(w,400,"Group name must be 2–100 characters");return}
  var id int64
  if e:=s.db.QueryRow(r.Context(),"INSERT INTO workspace_groups(name,description) VALUES($1,$2) RETURNING id",c.Name,c.Description).Scan(&id);e!=nil{fail(w,409,"Group name already exists");return}
  s.audit(r,actor.ID,"group.created",strconv.FormatInt(id,10))
  respond(w,201,map[string]any{"id":id});return
 }
 if c.GroupID<=0{fail(w,400,"Valid group ID required");return}
 if r.Method=="DELETE"{
  count,e:=s.db.Exec(r.Context(),"DELETE FROM workspace_groups WHERE id=$1",c.GroupID)
  if e!=nil{fail(w,500,"Unable to remove group");return}
  if count.RowsAffected()==0{fail(w,404,"Group not found");return}
  s.audit(r,actor.ID,"group.deleted",strconv.FormatInt(c.GroupID,10))
  respond(w,200,map[string]any{"ok":true});return
 }
 if len(c.Name)<2||len(c.Name)>100{fail(w,400,"Group name must be 2–100 characters");return}
 count,e:=s.db.Exec(r.Context(),"UPDATE workspace_groups SET name=$2,description=$3 WHERE id=$1",c.GroupID,c.Name,c.Description)
 if e!=nil{fail(w,409,"Group name already exists");return}
 if count.RowsAffected()==0{fail(w,404,"Group not found");return}
 s.audit(r,actor.ID,"group.updated",strconv.FormatInt(c.GroupID,10))
 respond(w,200,map[string]any{"ok":true})
}
