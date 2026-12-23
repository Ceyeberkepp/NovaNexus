package main

import (
 "errors"
 "net/http"
 "strconv"

 "github.com/jackc/pgx/v5"
)

// Group app bindings contain only approved catalog IDs, never OAuth tokens or chat context.
func (s *Server) groupWorkspaceAppsAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="GET"&&r.Method!="POST"{fail(w,405,"Method not allowed");return}
 group,err:=strconv.ParseInt(r.URL.Query().Get("group"),10,64)
 if err!=nil||group<=0{fail(w,400,"Invalid group");return}
 var req struct{Key,Action string}
 var appID int64
 if r.Method=="POST"{
  if asJSON(r,&req)!=nil||(req.Action!="add"&&req.Action!="remove"){fail(w,400,"Invalid app action");return}
  var ok bool;appID,ok=externalWorkspaceAppID(req.Key);if !ok{fail(w,400,"Invalid organization app");return}
 }
 ctx:=r.Context();tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Group apps unavailable");return};defer tx.Rollback(ctx)
 var owner int64
 // Lock group before mutations to serialize ownership and membership changes.
 err=tx.QueryRow(ctx,`SELECT g.owner_id FROM collaboration_groups g JOIN collaboration_group_members m ON m.group_id=g.id
 JOIN users u ON u.id=m.user_id AND u.active WHERE g.id=$1 AND m.user_id=$2 FOR UPDATE OF g FOR SHARE OF m,u`,group,actor.ID).Scan(&owner)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group access denied");return}
 if err!=nil{fail(w,503,"Group apps unavailable");return}
 canManage:=owner==actor.ID
 if r.Method=="POST"{
  if !canManage{fail(w,403,"Only the group owner can manage apps");return}
  if req.Action=="add"{
   var enabled bool
   err=tx.QueryRow(ctx,"SELECT enabled FROM workspace_external_apps WHERE id=$1 FOR SHARE",appID).Scan(&enabled)
   if errors.Is(err,pgx.ErrNoRows)||err==nil&&!enabled{fail(w,403,"App is not approved");return}
   if err!=nil{fail(w,503,"Group apps unavailable");return}
   _,err=tx.Exec(ctx,"INSERT INTO collaboration_group_apps(group_id,app_id) VALUES($1,$2) ON CONFLICT DO NOTHING",group,appID)
  }else{
   _,err=tx.Exec(ctx,"DELETE FROM collaboration_group_apps WHERE group_id=$1 AND app_id=$2",group,appID)
  }
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to save group apps");return}
  s.audit(r,actor.ID,"group.app."+req.Action,strconv.FormatInt(group,10)+":"+req.Key)
  respond(w,200,map[string]any{"ok":true});return
 }
 rows,err:=tx.Query(ctx,`SELECT a.id,a.name,a.description,a.publisher,a.url,(b.app_id IS NOT NULL)
 FROM workspace_external_apps a LEFT JOIN collaboration_group_apps b ON b.app_id=a.id AND b.group_id=$1
 WHERE a.enabled AND ($2::boolean OR b.app_id IS NOT NULL) ORDER BY a.name,a.id LIMIT 100`,group,canManage)
 if err!=nil{fail(w,503,"Group apps unavailable");return}
 apps:=make([]workspaceApp,0)
 for rows.Next(){
  var a workspaceApp;var id int64
  if rows.Scan(&id,&a.Name,&a.Description,&a.Publisher,&a.URL,&a.Added)!=nil{rows.Close();fail(w,503,"Group apps unavailable");return}
  a.Key="external:"+strconv.FormatInt(id,10);a.Enabled=true;a.Kind="external";a.Category="Organization links";apps=append(apps,a)
 }
 err=rows.Err();rows.Close();if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Group apps unavailable");return}
 respond(w,200,map[string]any{"apps":apps,"canManage":canManage})
}
