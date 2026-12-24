package main

import (
 "context"
 "crypto/sha256"
 "encoding/hex"
 "encoding/json"
 "errors"
 "net/http"
 "net/url"
 "strconv"
 "strings"

 "github.com/jackc/pgx/v5"
)

type workspaceApp struct {
 Key string `json:"key"`
 Name string `json:"name"`
 Description string `json:"description"`
 Category string `json:"category"`
 Publisher string `json:"publisher"`
 Kind string `json:"kind"`
 Tab string `json:"tab,omitempty"`
 URL string `json:"url,omitempty"`
 Enabled bool `json:"enabled"`
 Added bool `json:"added"`
 Pinned bool `json:"pinned"`
 ApprovalDigest string `json:"approvalDigest,omitempty"`
}

var coreWorkspaceApps=[]workspaceApp{
 {Key:"chat",Name:"Chat",Description:"Direct messages and authenticated attachments.",Category:"Communication",Publisher:"Cyverax",Kind:"native",Tab:"chats",Enabled:true},
 {Key:"calls",Name:"Calls",Description:"Start calls and review call activity.",Category:"Communication",Publisher:"Cyverax",Kind:"native",Tab:"calls",Enabled:true},
 {Key:"schedule",Name:"Schedule",Description:"Create and manage calendar events and meetings.",Category:"Productivity",Publisher:"Cyverax",Kind:"native",Tab:"schedule",Enabled:true},
 {Key:"groups",Name:"Groups",Description:"View and manage your workspace groups.",Category:"Collaboration",Publisher:"Cyverax",Kind:"native",Tab:"groups",Enabled:true},
 {Key:"assistant",Name:"AI Assistant",Description:"Use the workspace-configured AI assistant.",Category:"Productivity",Publisher:"Cyverax",Kind:"native",Tab:"ai",Enabled:true},
}

// Bind approval to the exact content shown to the administrator, not just the ID.
func workspaceAppApprovalDigest(app workspaceApp) string {
 payload,_:=json.Marshal([]string{app.Key,app.Name,app.Description,app.Publisher,app.URL})
 digest:=sha256.Sum256(payload)
 return hex.EncodeToString(digest[:])
}

func externalWorkspaceAppID(key string)(int64,bool){
 if !strings.HasPrefix(key,"external:"){return 0,false}
 id,err:=strconv.ParseInt(strings.TrimPrefix(key,"external:"),10,64)
 return id,err==nil&&id>0&&key=="external:"+strconv.FormatInt(id,10)
}
func safeWorkspaceAppURL(raw string)(string,bool){
 raw=strings.TrimSpace(raw)
 if len(raw)>2048||strings.ContainsAny(raw,"\r\n\t\\"){return "",false}
 u,err:=url.Parse(raw)
 if err!=nil||u.Scheme!="https"||u.Hostname()==""||u.User!=nil||u.Opaque!=""||strings.ContainsAny(u.Host," <>"){return "",false}
 return u.String(),true
}
func workspaceAppLabel(s string,max int)(string,bool){
 s=strings.TrimSpace(s)
 return s,len(s)>0&&len(s)<=max&&!strings.ContainsRune(s,0)
}
func aiWorkspaceAppEnabled(ctx context.Context,q interface{QueryRow(context.Context,string,...any) pgx.Row})(bool,error){
 var enabled bool
 err:=q.QueryRow(ctx,"SELECT COALESCE((SELECT value='true' FROM app_settings WHERE name='ai_enabled'),FALSE)").Scan(&enabled)
 return enabled,err
}

func(s *Server)workspaceAppsAPI(w http.ResponseWriter,r *http.Request){
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 ctx:=r.Context()
 if r.Method=="GET"{
  ai,err:=aiWorkspaceAppEnabled(ctx,s.db);if err!=nil{fail(w,503,"App catalog unavailable");return}
  rows,err:=s.db.Query(ctx,"SELECT app_key,pinned FROM workspace_app_selections WHERE user_id=$1",u.ID)
  if err!=nil{fail(w,503,"App catalog unavailable");return}
  selected:=map[string]bool{}
  for rows.Next(){var key string;var pinned bool;if rows.Scan(&key,&pinned)!=nil{rows.Close();fail(w,503,"App catalog unavailable");return};selected[key]=pinned}
  err=rows.Err();rows.Close();if err!=nil{fail(w,503,"App catalog unavailable");return}
  apps:=make([]workspaceApp,0,len(coreWorkspaceApps))
  for _,a:=range coreWorkspaceApps{
   if a.Key=="assistant"&&!ai{continue}
   a.Pinned,a.Added=selected[a.Key];apps=append(apps,a)
  }
  rows,err=s.db.Query(ctx,"SELECT id,name,description,publisher,url,enabled FROM workspace_external_apps WHERE enabled OR $1 ORDER BY name,id LIMIT 100",u.Role=="Admin")
  if err!=nil{fail(w,503,"App catalog unavailable");return};defer rows.Close()
  for rows.Next(){
   var id int64;var a workspaceApp
   if rows.Scan(&id,&a.Name,&a.Description,&a.Publisher,&a.URL,&a.Enabled)!=nil{fail(w,503,"App catalog unavailable");return}
   a.Key="external:"+strconv.FormatInt(id,10);a.Kind="external";a.Category="Organization links"
   if u.Role=="Admin"{a.ApprovalDigest=workspaceAppApprovalDigest(a)}
   if !a.Enabled{a.Pinned=false;a.Added=false}else{a.Pinned,a.Added=selected[a.Key]}
   apps=append(apps,a)
  }
  if rows.Err()!=nil{fail(w,503,"App catalog unavailable");return}
  respond(w,200,map[string]any{"apps":apps});return
 }
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 var req struct{Key,Action string}
 if asJSON(r,&req)!=nil||len(req.Key)>80{fail(w,400,"Invalid app request");return}
 switch req.Action{case "add","pin","unpin","remove":default:fail(w,400,"Invalid app action");return}
 // Removing an unavailable selection is safe; adding or pinning checks policy.
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"App settings unavailable");return};defer tx.Rollback(ctx)
 if req.Action=="add"||req.Action=="pin"{
  allowed:=false
  for _,a:=range coreWorkspaceApps{if a.Key==req.Key{allowed=true;break}}
  if req.Key=="assistant"{allowed,err=aiWorkspaceAppEnabled(ctx,tx);if err!=nil{fail(w,503,"App settings unavailable");return}}
  if id,ok:=externalWorkspaceAppID(req.Key);ok{
   err=tx.QueryRow(ctx,"SELECT enabled FROM workspace_external_apps WHERE id=$1 FOR SHARE",id).Scan(&allowed)
   if err!=nil&&!errors.Is(err,pgx.ErrNoRows){fail(w,503,"App settings unavailable");return}
  }
  if !allowed{fail(w,403,"App is not available");return}
 }
 switch req.Action{
 case "add":
  _,err=tx.Exec(ctx,"INSERT INTO workspace_app_selections(user_id,app_key,pinned) VALUES($1,$2,FALSE) ON CONFLICT DO NOTHING",u.ID,req.Key)
 case "pin":
  tag,e:=tx.Exec(ctx,"UPDATE workspace_app_selections SET pinned=TRUE WHERE user_id=$1 AND app_key=$2",u.ID,req.Key)
  if e==nil&&tag.RowsAffected()!=1{fail(w,409,"Add this app before pinning it");return};err=e
 case "unpin":
  _,err=tx.Exec(ctx,"UPDATE workspace_app_selections SET pinned=FALSE WHERE user_id=$1 AND app_key=$2",u.ID,req.Key)
 case "remove":
  _,err=tx.Exec(ctx,"DELETE FROM workspace_app_selections WHERE user_id=$1 AND app_key=$2",u.ID,req.Key)
 }
 if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to save app settings");return}
 s.audit(r,u.ID,"app."+req.Action,req.Key)
 respond(w,200,map[string]any{"ok":true})
}
func(s *Server)adminWorkspaceAppsAPI(w http.ResponseWriter,r *http.Request){
 actor,ok:=s.administrator(w,r);if !ok{return}
 if r.Method!="POST"&&r.Method!="PUT"&&r.Method!="PATCH"&&r.Method!="DELETE"{fail(w,405,"Method not allowed");return}
 var req struct{ID int64;Name,Description,Publisher,URL,ApprovalDigest string;Enabled *bool}
 if asJSON(r,&req)!=nil{fail(w,400,"Invalid integration request");return}
 ctx:=r.Context()
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"App catalog unavailable");return};defer tx.Rollback(ctx)
 if r.Method=="POST"{
  name,nOK:=workspaceAppLabel(req.Name,100);desc,dOK:=workspaceAppLabel(req.Description,500);pub,pOK:=workspaceAppLabel(req.Publisher,100);link,uOK:=safeWorkspaceAppURL(req.URL)
  if !nOK||!dOK||!pOK||!uOK{fail(w,400,"Name, description, publisher and HTTPS URL required");return}
  if _,err=tx.Exec(ctx,"SELECT pg_advisory_xact_lock(771835921)");err!=nil{fail(w,503,"App catalog unavailable");return}
  var count int
  if err=tx.QueryRow(ctx,"SELECT count(*) FROM workspace_external_apps").Scan(&count);err!=nil{fail(w,503,"App catalog unavailable");return}
  if count>=100{fail(w,409,"Organization catalog limit reached");return}
  var id int64
  err=tx.QueryRow(ctx,"INSERT INTO workspace_external_apps(name,description,publisher,url,enabled) VALUES($1,$2,$3,$4,FALSE) RETURNING id",name,desc,pub,link).Scan(&id)
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,409,"Unable to create organization link");return}
  s.audit(r,actor.ID,"app.catalog_created","external:"+strconv.FormatInt(id,10))
  respond(w,201,map[string]any{"id":id});return
 }
 if req.ID<=0{fail(w,400,"Invalid app ID");return}
 key:="external:"+strconv.FormatInt(req.ID,10)
 var operation string
 if r.Method=="PUT"{
  // Editing any catalog entry revokes the prior approval and its shortcuts.
  // The replacement must be explicitly reviewed and approved separately.
  if req.Enabled!=nil{fail(w,400,"Approval must be a separate action");return}
  name,nOK:=workspaceAppLabel(req.Name,100);desc,dOK:=workspaceAppLabel(req.Description,500);pub,pOK:=workspaceAppLabel(req.Publisher,100);link,uOK:=safeWorkspaceAppURL(req.URL)
  if !nOK||!dOK||!pOK||!uOK{fail(w,400,"Name, description, publisher and HTTPS URL required");return}
  tag,e:=tx.Exec(ctx,"UPDATE workspace_external_apps SET name=$2,description=$3,publisher=$4,url=$5,enabled=FALSE WHERE id=$1",req.ID,name,desc,pub,link)
  if e!=nil{fail(w,409,"Unable to edit organization app");return}
  if tag.RowsAffected()!=1{fail(w,404,"App not found");return}
  operation="catalog_edited";_,err=tx.Exec(ctx,"DELETE FROM workspace_app_selections WHERE app_key=$1",key);if err==nil{_,err=tx.Exec(ctx,"DELETE FROM collaboration_group_apps WHERE app_id=$1",req.ID)}
 }else if r.Method=="PATCH"{
  if req.Enabled==nil{fail(w,400,"Explicit approval required");return}
  if *req.Enabled{
   if len(req.ApprovalDigest)!=64{fail(w,400,"Review the current organization link before approving");return}
   current:=workspaceApp{Key:key}
   e:=tx.QueryRow(ctx,"SELECT name,description,publisher,url FROM workspace_external_apps WHERE id=$1 FOR UPDATE",req.ID).Scan(&current.Name,&current.Description,&current.Publisher,&current.URL)
   if errors.Is(e,pgx.ErrNoRows){fail(w,404,"App not found");return}
   if e!=nil{fail(w,503,"Unable to review organization app");return}
   if req.ApprovalDigest!=workspaceAppApprovalDigest(current){fail(w,409,"Organization link changed. Refresh and review before approving.");return}
  }
  tag,e:=tx.Exec(ctx,"UPDATE workspace_external_apps SET enabled=$2 WHERE id=$1",req.ID,*req.Enabled)
  if e!=nil{fail(w,503,"Unable to update organization app");return}
  if tag.RowsAffected()!=1{fail(w,404,"App not found");return}
  operation="catalog_enabled"
  if !*req.Enabled{operation="catalog_disabled";_,err=tx.Exec(ctx,"DELETE FROM workspace_app_selections WHERE app_key=$1",key);if err==nil{_,err=tx.Exec(ctx,"DELETE FROM collaboration_group_apps WHERE app_id=$1",req.ID)}}
 }else{
  tag,e:=tx.Exec(ctx,"DELETE FROM workspace_external_apps WHERE id=$1",req.ID)
  if e!=nil{fail(w,503,"Unable to remove organization app");return}
  if tag.RowsAffected()!=1{fail(w,404,"App not found");return}
  operation="catalog_removed";_,err=tx.Exec(ctx,"DELETE FROM workspace_app_selections WHERE app_key=$1",key)
 }
 if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to save organization app");return}
 s.audit(r,actor.ID,"app."+operation,key)
 respond(w,200,map[string]any{"ok":true})
}
