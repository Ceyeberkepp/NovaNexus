package main

import (
 "errors"
 "net/http"
 "strings"
 "time"

 "github.com/jackc/pgx/v5"
)

// Search uses a literal case-insensitive substring and never queries other groups.
func(s *Server) groupMessageSearchAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 var req struct{Group,Before int64;Query string;FilesOnly bool}
 if asJSON(r,&req)!=nil{fail(w,400,"Invalid search request");return}
 q:=strings.TrimSpace(req.Query)
 if req.Group<=0||req.Before<0||(len(q)<2&&!(req.FilesOnly&&q==""))||len(q)>100||strings.ContainsRune(q,0){fail(w,400,"Search must contain 2–100 bytes");return}
 ctx:=r.Context()
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Search unavailable");return};defer tx.Rollback(ctx)
 var member int64
 err=tx.QueryRow(ctx,`SELECT m.user_id FROM collaboration_groups g JOIN collaboration_group_members m ON m.group_id=g.id
 JOIN users u ON u.id=m.user_id AND u.active WHERE g.id=$1 AND m.user_id=$2 FOR SHARE OF g,m,u`,req.Group,actor.ID).Scan(&member)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group conversation access denied");return}
 if err!=nil{fail(w,503,"Search unavailable");return}
 // The statement timeout caps work on especially large groups.
 if _,err=tx.Exec(ctx,"SET LOCAL statement_timeout = '3s'");err!=nil{fail(w,503,"Search unavailable");return}
 rows,err:=tx.Query(ctx,`SELECT m.id,m.sender_id,u.name,m.body,m.created_at,COALESCE(a.filename,''),COALESCE(a.content_type,''),COALESCE(a.size_bytes,0)
 FROM collaboration_group_messages m JOIN users u ON u.id=m.sender_id LEFT JOIN collaboration_group_attachments a ON a.message_id=m.id
 WHERE m.group_id=$1 AND ($2::bigint=0 OR m.id<$2) AND (NOT $4::boolean OR a.message_id IS NOT NULL) AND ($3='' OR CASE WHEN $4::boolean THEN strpos(lower(a.filename),lower($3))>0 ELSE strpos(lower(m.body),lower($3))>0 END) ORDER BY m.id DESC LIMIT 31`,req.Group,req.Before,q,req.FilesOnly)
 if err!=nil{fail(w,503,"Search unavailable; try a narrower term");return}
 matches:=make([]map[string]any,0,31)
 var next int64;hasMore:=false
 for rows.Next(){
  var id,sender int64;var name,body,filename,kind string;var size int;var when time.Time
  if rows.Scan(&id,&sender,&name,&body,&when,&filename,&kind,&size)!=nil{rows.Close();fail(w,503,"Search unavailable");return}
  if len(matches)<30{
   item:=map[string]any{"id":id,"sender":sender,"senderName":name,"text":body,"created_at":when}
   if size>0{item["attachment"]=groupAttachmentMetadata(req.Group,id,filename,kind,size)}
   matches=append(matches,item);next=id
  }else{hasMore=true}
 }
 err=rows.Err();rows.Close()
 if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Search unavailable; try a narrower term");return}
 if !hasMore{next=0}
 respond(w,200,map[string]any{"messages":matches,"nextBefore":next})
}
