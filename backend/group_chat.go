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

// Collaboration groups are private conversations, completely separate from RBAC.
func (s *Server) groupChatsAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 ctx:=r.Context()
 if r.Method=="GET"{
  after,limit:=int64(0),250
  if raw:=r.URL.Query().Get("after");raw!=""{v,e:=strconv.ParseInt(raw,10,64);if e!=nil||v<0{fail(w,400,"Invalid group directory cursor");return};after=v}
  if raw:=r.URL.Query().Get("limit");raw!=""{v,e:=strconv.Atoi(raw);if e!=nil||v<1||v>250{fail(w,400,"Group directory limit must be 1–250");return};limit=v}
  rows,err:=s.db.Query(ctx,`SELECT g.id,g.name,g.description,g.owner_id,
  COALESCE(array_agg(m.user_id ORDER BY m.user_id),'{}'::bigint[])
  FROM collaboration_groups g JOIN collaboration_group_members own ON own.group_id=g.id AND own.user_id=$1
  JOIN collaboration_group_members m ON m.group_id=g.id
  WHERE g.id>$2 GROUP BY g.id ORDER BY g.id LIMIT $3`,actor.ID,after,limit+1)
  if err!=nil{fail(w,503,"Collaboration groups unavailable");return};defer rows.Close()
  groups:=make([]map[string]any,0)
  for rows.Next(){var id,owner int64;var name,description string;var members []int64
   if rows.Scan(&id,&name,&description,&owner,&members)!=nil{fail(w,503,"Collaboration groups unavailable");return}
   groups=append(groups,map[string]any{"id":id,"name":name,"description":description,"owner":owner,"members":members})
  }
  if rows.Err()!=nil{fail(w,503,"Collaboration groups unavailable");return}
  var nextAfter any
  if len(groups)>limit{groups=groups[:limit];nextAfter=groups[len(groups)-1]["id"]}
  respond(w,200,map[string]any{"groups":groups,"nextAfter":nextAfter});return
 }
 if r.Method!="POST"&&r.Method!="PATCH"{fail(w,405,"Method not allowed");return}
 var req struct{GroupID,UserID int64;Name,Description,Action,ConfirmName string;MemberIDs []int64}
 if asJSON(r,&req)!=nil{fail(w,400,"Invalid collaboration group request");return}
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Collaboration groups unavailable");return};defer tx.Rollback(ctx)
 if r.Method=="POST"{
  name,description:=strings.TrimSpace(req.Name),strings.TrimSpace(req.Description)
  if len(name)<2||len(name)>100||len(description)>500||strings.ContainsRune(name,0)||strings.ContainsRune(description,0){fail(w,400,"Group name must be 2–100 bytes; description max 500 bytes");return}
  // Validate the entire roster before creating anything. All membership writes
  // are part of the same transaction, so an invalid invite cannot leave a partial group.
  if len(req.MemberIDs)>100{fail(w,400,"Select at most 100 initial members");return}
  seen:=map[int64]bool{actor.ID:true}
  for _,memberID:=range req.MemberIDs{
   if memberID<=0||seen[memberID]{fail(w,400,"Invalid or duplicate group member");return}
   seen[memberID]=true
   var activeID int64
   err=tx.QueryRow(ctx,"SELECT id FROM users WHERE id=$1 AND active FOR SHARE",memberID).Scan(&activeID)
   if errors.Is(err,pgx.ErrNoRows){fail(w,404,"An invited member is not active or does not exist");return}
   if err!=nil{fail(w,503,"User unavailable");return}
  }
  var id int64
  err=tx.QueryRow(ctx,"INSERT INTO collaboration_groups(name,description,owner_id) VALUES($1,$2,$3) RETURNING id",name,description,actor.ID).Scan(&id)
  if err!=nil{fail(w,503,"Unable to create group");return}
  if _,err=tx.Exec(ctx,"INSERT INTO collaboration_group_members(group_id,user_id) VALUES($1,$2)",id,actor.ID);err!=nil{fail(w,503,"Unable to create group");return}
  for _,memberID:=range req.MemberIDs{
   if _,err=tx.Exec(ctx,"INSERT INTO collaboration_group_members(group_id,user_id) VALUES($1,$2)",id,memberID);err!=nil{fail(w,503,"Unable to create group");return}
  }
  if tx.Commit(ctx)!=nil{fail(w,503,"Unable to create group");return}
  s.audit(r,actor.ID,"collaboration.group_created",strconv.FormatInt(id,10))
  respond(w,201,map[string]any{"id":id});return
 }
 groupAction:=req.Action=="update_details"||req.Action=="delete_group"
 if req.GroupID<=0||(!groupAction&&(req.UserID<=0||(req.Action!="add_member"&&req.Action!="remove_member"&&req.Action!="leave"&&req.Action!="transfer_owner"))){fail(w,400,"Invalid group request");return}
 var owner int64;var currentName string
 err=tx.QueryRow(ctx,`SELECT g.owner_id,g.name FROM collaboration_groups g JOIN collaboration_group_members m ON m.group_id=g.id AND m.user_id=$2
 WHERE g.id=$1 FOR UPDATE OF g`,req.GroupID,actor.ID).Scan(&owner,&currentName)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group access denied");return}
 if err!=nil{fail(w,503,"Collaboration groups unavailable");return}
 if groupAction{
  if owner!=actor.ID{fail(w,403,"Only the group owner can manage group details");return}
  if req.Action=="update_details"{
   name,description:=strings.TrimSpace(req.Name),strings.TrimSpace(req.Description)
   if len(name)<2||len(name)>100||len(description)>500||strings.ContainsRune(name,0)||strings.ContainsRune(description,0){fail(w,400,"Group name must be 2–100 bytes; description max 500 bytes");return}
   _,err=tx.Exec(ctx,"UPDATE collaboration_groups SET name=$1,description=$2 WHERE id=$3",name,description,req.GroupID)
  }else{
   if req.ConfirmName!=currentName{fail(w,409,"Enter the exact current group name to confirm deletion");return}
   // Memberships, cursors and messages cascade only for this private group.
   _,err=tx.Exec(ctx,"DELETE FROM collaboration_groups WHERE id=$1",req.GroupID)
  }
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to update group");return}
  s.audit(r,actor.ID,"collaboration."+req.Action,strconv.FormatInt(req.GroupID,10))
  respond(w,200,map[string]any{"ok":true});return
 }
 if req.Action=="leave"{
  if req.UserID!=actor.ID||owner==actor.ID{fail(w,403,"The group owner cannot leave");return}
 }else if owner!=actor.ID||req.UserID==owner{fail(w,403,"Only the group owner can change other members");return}
 if req.Action=="add_member"{
  // As with initial invitations and owner transfer, hold the active user row
  // through the membership write; account deactivation must serialize with it.
  var activeID int64
  err=tx.QueryRow(ctx,"SELECT id FROM users WHERE id=$1 AND active FOR SHARE",req.UserID).Scan(&activeID)
  if errors.Is(err,pgx.ErrNoRows){fail(w,404,"Active user not found");return}
  if err!=nil{fail(w,503,"User unavailable");return}
  _,err=tx.Exec(ctx,"INSERT INTO collaboration_group_members(group_id,user_id,last_read_id) SELECT $1,$2,COALESCE(MAX(id),0) FROM collaboration_group_messages WHERE group_id=$1 ON CONFLICT DO NOTHING",req.GroupID,req.UserID)
 }else if req.Action=="transfer_owner"{
  // The locked group row serializes transfers, membership changes and sends.
  // Only an active existing member is eligible; do not implicitly add anyone.
  var target int64
  err=tx.QueryRow(ctx,`SELECT m.user_id FROM collaboration_group_members m
   JOIN users u ON u.id=m.user_id AND u.active
   WHERE m.group_id=$1 AND m.user_id=$2 FOR SHARE OF m,u`,req.GroupID,req.UserID).Scan(&target)
  if errors.Is(err,pgx.ErrNoRows){fail(w,404,"Active group member not found");return}
  if err!=nil{fail(w,503,"Group member unavailable");return}
  _,err=tx.Exec(ctx,"UPDATE collaboration_groups SET owner_id=$1 WHERE id=$2",target,req.GroupID)
 }else{
  _,err=tx.Exec(ctx,"DELETE FROM collaboration_group_members WHERE group_id=$1 AND user_id=$2",req.GroupID,req.UserID)
 }
 if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to update membership");return}
 s.audit(r,actor.ID,"collaboration."+req.Action,strconv.FormatInt(req.GroupID,10)+":"+strconv.FormatInt(req.UserID,10))
 respond(w,200,map[string]any{"ok":true})
}

func (s *Server) groupChatMessagesAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="GET"&&r.Method!="POST"&&r.Method!="PATCH"{fail(w,405,"Method not allowed");return}
 group,err:=strconv.ParseInt(r.URL.Query().Get("group"),10,64)
 if err!=nil||group<=0{fail(w,400,"Invalid group");return}
 ctx:=r.Context()
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Group conversations unavailable");return};defer tx.Rollback(ctx)
 // The same membership and permission rows remain locked until the read or
 // write finishes. A concurrent removal or permission change cannot slip in.
 var member int64
 // Serialize sends within one group so a read cursor cannot skip a late-committing older message ID.
 lockClause:=" FOR SHARE OF g,m,u"
 if r.Method=="POST"||r.Method=="PATCH"{lockClause=" FOR UPDATE OF g FOR SHARE OF m,u"}
 err=tx.QueryRow(ctx,`SELECT m.user_id FROM collaboration_groups g JOIN collaboration_group_members m ON m.group_id=g.id
 JOIN users u ON u.id=m.user_id AND u.active WHERE g.id=$1 AND m.user_id=$2`+lockClause,group,actor.ID).Scan(&member)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group conversation access denied");return}
 if err!=nil{fail(w,503,"Group conversations unavailable");return}
 if r.Method=="PATCH"{groupMessageEdit(w,r,tx,group,actor.ID);return}
 if r.Method=="GET"{
  // Keyset pagination is bounded and scoped to the already-authorized group.
  // The forward cursor lets polling catch up without skipping a burst of messages.
  before,after:=int64(0),int64(0);limit:=100
  if r.URL.Query().Has("before"){
   before,err=strconv.ParseInt(r.URL.Query().Get("before"),10,64)
   if err!=nil||before<=0{fail(w,400,"Invalid before cursor");return}
  }
  if r.URL.Query().Has("after"){
   after,err=strconv.ParseInt(r.URL.Query().Get("after"),10,64)
   if err!=nil||after<=0||before>0{fail(w,400,"Invalid after cursor");return}
  }
  if r.URL.Query().Has("limit"){
   limit,err=strconv.Atoi(r.URL.Query().Get("limit"))
   if err!=nil||limit<1||limit>100{fail(w,400,"Page size must be 1–100");return}
  }
  query:=`SELECT id,sender_id,sender_name,body,created_at,filename,content_type,size_bytes,priority,revision FROM
   (SELECT m.id,m.sender_id,u.name AS sender_name,m.body,m.created_at,COALESCE(a.filename,'') AS filename,COALESCE(a.content_type,'') AS content_type,COALESCE(a.size_bytes,0) AS size_bytes,m.priority,m.revision FROM collaboration_group_messages m
   JOIN users u ON u.id=m.sender_id LEFT JOIN collaboration_group_attachments a ON a.message_id=m.id WHERE m.group_id=$1 AND ($2::bigint=0 OR m.id<$2) ORDER BY m.id DESC LIMIT $3) recent ORDER BY id`
  cursor:=before
  if after>0{
   cursor=after
   query=`SELECT m.id,m.sender_id,u.name,m.body,m.created_at,COALESCE(a.filename,''),COALESCE(a.content_type,''),COALESCE(a.size_bytes,0),m.priority,m.revision FROM collaboration_group_messages m
   JOIN users u ON u.id=m.sender_id LEFT JOIN collaboration_group_attachments a ON a.message_id=m.id WHERE m.group_id=$1 AND m.id>$2 ORDER BY m.id LIMIT $3`
  }
  rows,err:=tx.Query(ctx,query,group,cursor,limit+1)
  if err!=nil{fail(w,503,"Group conversation unavailable");return}
  messages:=make([]map[string]any,0)
  for rows.Next(){
   var id,sender int64;var name,body,filename,kind string;var when time.Time;var size,revision int;var priority string
   if rows.Scan(&id,&sender,&name,&body,&when,&filename,&kind,&size,&priority,&revision)!=nil{rows.Close();fail(w,503,"Group conversation unavailable");return}
   message:=map[string]any{"id":id,"sender":sender,"senderName":name,"text":body,"created_at":when,"priority":priority,"revision":revision}
   if size>0{message["attachment"]=groupAttachmentMetadata(group,id,filename,kind,size)}
   messages=append(messages,message)
  }
  err=rows.Err();rows.Close()
  if err!=nil{fail(w,503,"Group conversation unavailable");return}
  editAfter:=int64(0);initialEditCursor:=!r.URL.Query().Has("editAfter")
  if !initialEditCursor{editAfter,err=strconv.ParseInt(r.URL.Query().Get("editAfter"),10,64);if err!=nil||editAfter<0{fail(w,400,"Invalid edit cursor");return}}
  edits,editCursor,hasMoreEdits,err:=groupMessageEditPage(ctx,tx,group,editAfter,initialEditCursor)
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Group conversation unavailable");return}
  hasMore:=len(messages)>limit
  if hasMore{if after>0{messages=messages[:limit]}else{messages=messages[1:]}}
  respond(w,200,map[string]any{"messages":messages,"hasMore":hasMore,"edits":edits,"editCursor":editCursor,"hasMoreEdits":hasMoreEdits});return
 }
 var req struct{Text,Nonce,Priority string}
 if asJSON(r,&req)!=nil||!groupChatNonce.MatchString(req.Nonce){fail(w,400,"Invalid message request");return}
 body,valid:=groupChatText(req.Text)
 if !valid{fail(w,400,"Message must contain 1–4000 bytes");return}
 priority,validPriority:=groupMessagePriority(req.Priority,true)
 if !validPriority{fail(w,400,"Invalid message priority");return}
 var id int64;var when time.Time;var storedBody,storedPriority string;var revision int
 // Retry of the same nonce and content is idempotent; reuse with a changed
 // message is rejected instead of silently editing the previously sent text.
 err=tx.QueryRow(ctx,`INSERT INTO collaboration_group_messages(group_id,sender_id,body,client_nonce,priority)
 VALUES($1,$2,$3,$4,$5) ON CONFLICT(group_id,sender_id,client_nonce)
 DO UPDATE SET client_nonce=EXCLUDED.client_nonce
 WHERE COALESCE(collaboration_group_messages.original_body_hash,sha256(convert_to(collaboration_group_messages.body,'UTF8')))=sha256(convert_to(EXCLUDED.body,'UTF8'))
 AND COALESCE(collaboration_group_messages.original_priority,collaboration_group_messages.priority)=EXCLUDED.priority
 AND NOT EXISTS(SELECT 1 FROM collaboration_group_attachments a WHERE a.message_id=collaboration_group_messages.id)
 RETURNING id,created_at,body,priority,revision`,group,actor.ID,body,req.Nonce,priority).Scan(&id,&when,&storedBody,&storedPriority,&revision)
 if errors.Is(err,pgx.ErrNoRows){fail(w,409,"Message reference already used");return}
 if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to send group message");return}
 respond(w,201,map[string]any{"message":map[string]any{"id":id,"sender":actor.ID,"senderName":actor.Name,"text":storedBody,"created_at":when,"priority":storedPriority,"revision":revision}})
}

