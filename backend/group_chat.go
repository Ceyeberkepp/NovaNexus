package main

import (
 "errors"
 "net/http"
 "regexp"
 "strconv"
 "strings"
 "time"

 "github.com/jackc/pgx/v5"
)

var groupChatNonce = regexp.MustCompile("^[a-zA-Z0-9_-]{16,64}$")
func groupChatText(text string) (string,bool) {
 text=strings.TrimSpace(text)
 return text,len(text)>0&&len(text)<=4000&& !strings.ContainsRune(text,0)
}

// Only custom groups are eligible. Admins may configure chat without
// automatically gaining access to the group's conversation.
func (s *Server) groupChatsAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="GET"{fail(w,405,"Method not allowed");return}
 rows,err:=s.db.Query(r.Context(),`SELECT g.id,g.name,g.group_chat_enabled,g.members_view,m.user_id IS NOT NULL
 FROM workspace_groups g LEFT JOIN group_members m ON m.group_id=g.id AND m.user_id=$1
 WHERE g.system_role IS NULL AND ($2 OR (m.user_id IS NOT NULL AND g.group_chat_enabled AND g.members_view))
 ORDER BY g.name,g.id LIMIT 250`,actor.ID,actor.Role=="Admin")
 if err!=nil{fail(w,503,"Group conversations unavailable");return};defer rows.Close()
 groups:=make([]map[string]any,0)
 for rows.Next(){
  var id int64;var name string;var enabled,visible,member bool
  if rows.Scan(&id,&name,&enabled,&visible,&member)!=nil{fail(w,503,"Group conversations unavailable");return}
  groups=append(groups,map[string]any{"id":id,"name":name,"enabled":enabled,"rosterVisible":visible,"canChat":enabled&&visible&&member})
 }
 if rows.Err()!=nil{fail(w,503,"Group conversations unavailable");return}
 respond(w,200,map[string]any{"groups":groups})
}

func (s *Server) groupChatPolicyAPI(w http.ResponseWriter,r *http.Request){
 actor,ok:=s.administrator(w,r);if !ok{return}
 if r.Method!="PATCH"{fail(w,405,"Method not allowed");return}
 var req struct{GroupID int64;Enabled *bool}
 if asJSON(r,&req)!=nil||req.GroupID<=0||req.Enabled==nil{fail(w,400,"Group and explicit chat permission required");return}
 tag,err:=s.db.Exec(r.Context(),`UPDATE workspace_groups SET group_chat_enabled=$2 WHERE id=$1 AND system_role IS NULL
 AND (NOT $2 OR members_view)
 AND EXISTS(SELECT 1 FROM users WHERE id=$3 AND active AND role='Admin')`,req.GroupID,*req.Enabled,actor.ID)
 if err!=nil{fail(w,503,"Group chat permission unavailable");return}
 if tag.RowsAffected()!=1{fail(w,403,"Custom group with visible roster and administrator access required");return}
 action:="group.chat_disabled";if *req.Enabled{action="group.chat_enabled"}
 s.audit(r,actor.ID,action,strconv.FormatInt(req.GroupID,10))
 respond(w,200,map[string]any{"ok":true})
}

func (s *Server) groupChatMessagesAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="GET"&&r.Method!="POST"{fail(w,405,"Method not allowed");return}
 group,err:=strconv.ParseInt(r.URL.Query().Get("group"),10,64)
 if err!=nil||group<=0{fail(w,400,"Invalid group");return}
 ctx:=r.Context()
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Group conversations unavailable");return};defer tx.Rollback(ctx)
 // The same membership and permission rows remain locked until the read or
 // write finishes. A concurrent removal or permission change cannot slip in.
 var member int64
 err=tx.QueryRow(ctx,`SELECT m.user_id FROM workspace_groups g JOIN group_members m ON m.group_id=g.id
 JOIN users u ON u.id=m.user_id AND u.active WHERE g.id=$1 AND m.user_id=$2 AND g.system_role IS NULL
 AND g.group_chat_enabled AND g.members_view FOR SHARE OF g,m,u`,group,actor.ID).Scan(&member)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group conversation access denied");return}
 if err!=nil{fail(w,503,"Group conversations unavailable");return}
 if r.Method=="GET"{
  rows,err:=tx.Query(ctx,`SELECT id,sender_id,sender_name,body,created_at FROM
   (SELECT m.id,m.sender_id,u.name AS sender_name,m.body,m.created_at FROM workspace_group_messages m
   JOIN users u ON u.id=m.sender_id WHERE m.group_id=$1 ORDER BY m.id DESC LIMIT 100) recent ORDER BY id`,group)
  if err!=nil{fail(w,503,"Group conversation unavailable");return}
  messages:=make([]map[string]any,0)
  for rows.Next(){
   var id,sender int64;var name,body string;var when time.Time
   if rows.Scan(&id,&sender,&name,&body,&when)!=nil{rows.Close();fail(w,503,"Group conversation unavailable");return}
   messages=append(messages,map[string]any{"id":id,"sender":sender,"senderName":name,"text":body,"created_at":when})
  }
  err=rows.Err();rows.Close()
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Group conversation unavailable");return}
  respond(w,200,map[string]any{"messages":messages});return
 }
 var req struct{Text,Nonce string}
 if asJSON(r,&req)!=nil||!groupChatNonce.MatchString(req.Nonce){fail(w,400,"Invalid message request");return}
 body,valid:=groupChatText(req.Text)
 if !valid{fail(w,400,"Message must contain 1–4000 bytes");return}
 var id int64;var when time.Time
 // Retry of the same nonce and content is idempotent; reuse with a changed
 // message is rejected instead of silently editing the previously sent text.
 err=tx.QueryRow(ctx,`INSERT INTO workspace_group_messages(group_id,sender_id,body,client_nonce)
 VALUES($1,$2,$3,$4) ON CONFLICT(group_id,sender_id,client_nonce)
 DO UPDATE SET client_nonce=EXCLUDED.client_nonce WHERE workspace_group_messages.body=EXCLUDED.body
 RETURNING id,created_at`,group,actor.ID,body,req.Nonce).Scan(&id,&when)
 if errors.Is(err,pgx.ErrNoRows){fail(w,409,"Message reference already used");return}
 if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to send group message");return}
 respond(w,201,map[string]any{"message":map[string]any{"id":id,"sender":actor.ID,"senderName":actor.Name,"text":body,"created_at":when}})
}
