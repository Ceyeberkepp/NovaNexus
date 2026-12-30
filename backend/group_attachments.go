package main

import (
 "errors"
 "io"
 "mime"
 "net/http"
 "strconv"
 "time"

 "github.com/jackc/pgx/v5"
)

func groupAttachmentMetadata(group,id int64,name,kind string,size int) map[string]any {
 return map[string]any{"name":name,"type":kind,"size":size,"url":"/api/collaboration/groups/attachment?group="+strconv.FormatInt(group,10)+"&id="+strconv.FormatInt(id,10)}
}

// Files are visible only to current active members of this private group.
func(s *Server) groupAttachmentAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 group,err:=strconv.ParseInt(r.URL.Query().Get("group"),10,64)
 if err!=nil||group<=0{fail(w,400,"Invalid group");return}
 ctx:=r.Context()
 if r.Method=="GET"{
  id,err:=strconv.ParseInt(r.URL.Query().Get("id"),10,64)
  if err!=nil||id<=0{fail(w,400,"Invalid attachment ID");return}
  var name,kind string;var data []byte
  err=s.db.QueryRow(ctx,`SELECT a.filename,a.content_type,a.content FROM collaboration_group_attachments a
   JOIN collaboration_group_messages m ON m.id=a.message_id
   JOIN collaboration_group_members gm ON gm.group_id=m.group_id AND gm.user_id=$3
   JOIN users u ON u.id=gm.user_id AND u.active
   WHERE m.group_id=$1 AND m.id=$2`,group,id,actor.ID).Scan(&name,&kind,&data)
  if errors.Is(err,pgx.ErrNoRows){fail(w,404,"Attachment not found");return}
  if err!=nil{fail(w,503,"Attachment unavailable");return}
  if r.URL.Query().Get("document")=="1"{serveDocumentPreviewRequest(w,r,name,data);return}
  w.Header().Set("Content-Type",kind)
  disposition:="attachment"
  if r.URL.Query().Get("preview")=="1"&&(kind=="image/jpeg"||kind=="image/png"||kind=="image/gif"||kind=="image/webp"){disposition="inline"}
  w.Header().Set("Content-Disposition",mime.FormatMediaType(disposition,map[string]string{"filename":name}))
  w.Header().Set("Cache-Control","private, no-store")
  w.Header().Set("X-Content-Type-Options","nosniff")
  w.Header().Set("Content-Length",strconv.Itoa(len(data)))
  _,_=w.Write(data);return
 }
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 // Reject unauthorized uploads before reading their bodies; recheck under lock below.
 var allowed bool
 if err=s.db.QueryRow(ctx,`SELECT EXISTS(SELECT 1 FROM collaboration_group_members m JOIN users u ON u.id=m.user_id AND u.active WHERE m.group_id=$1 AND m.user_id=$2)`,group,actor.ID).Scan(&allowed);err!=nil{fail(w,503,"Group unavailable");return}
 if !allowed{fail(w,403,"Group conversation access denied");return}
 controller:=http.NewResponseController(w)
 if err=controller.SetReadDeadline(time.Now().Add(2*time.Minute));err!=nil&&err!=http.ErrNotSupported{fail(w,503,"Upload unavailable");return}
 if err=controller.SetWriteDeadline(time.Now().Add(2*time.Minute+15*time.Second));err!=nil&&err!=http.ErrNotSupported{fail(w,503,"Upload unavailable");return}
 r.Body=http.MaxBytesReader(w,r.Body,maxMessageAttachmentBytes+(1<<20))
 if err=r.ParseMultipartForm(1<<20);err!=nil{fail(w,413,"File must be no larger than 10 MB");return}
 if r.MultipartForm!=nil{defer r.MultipartForm.RemoveAll()}
 nonce:=r.FormValue("nonce")
 if !groupChatNonce.MatchString(nonce){fail(w,400,"Invalid message reference");return}
 file,header,err:=r.FormFile("file");if err!=nil{fail(w,400,"Select a file to send");return};defer file.Close()
 if header.Size<=0||header.Size>maxMessageAttachmentBytes{fail(w,413,"File must be 1 byte–10 MB");return}
 data,err:=io.ReadAll(io.LimitReader(file,maxMessageAttachmentBytes+1))
 if err!=nil||len(data)==0||len(data)>maxMessageAttachmentBytes{fail(w,413,"File must be 1 byte–10 MB");return}
 name:=safeAttachmentName(header.Filename)
 kind:=http.DetectContentType(data)
 if kind!="image/jpeg"&&kind!="image/png"&&kind!="image/gif"&&kind!="image/webp"{kind="application/octet-stream"}
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Upload unavailable");return};defer tx.Rollback(ctx)
 var member int64
 // Match text message lock order so membership revocation and unread cursors
 // cannot race a file send.
 err=tx.QueryRow(ctx,`SELECT m.user_id FROM collaboration_groups g JOIN collaboration_group_members m ON m.group_id=g.id
 JOIN users u ON u.id=m.user_id AND u.active WHERE g.id=$1 AND m.user_id=$2 FOR UPDATE OF g FOR SHARE OF m,u`,group,actor.ID).Scan(&member)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group conversation access denied");return}
 if err!=nil{fail(w,503,"Group unavailable");return}
 var id int64;var created time.Time
 body:="Attachment: "+name
 err=tx.QueryRow(ctx,`INSERT INTO collaboration_group_messages(group_id,sender_id,body,client_nonce)
 VALUES($1,$2,$3,$4) ON CONFLICT(group_id,sender_id,client_nonce) DO NOTHING RETURNING id,created_at`,group,actor.ID,body,nonce).Scan(&id,&created)
 if errors.Is(err,pgx.ErrNoRows){
  // Same nonce can replay only the identical attachment; it must not replace text or another file.
  err=tx.QueryRow(ctx,`SELECT m.id,m.created_at FROM collaboration_group_messages m JOIN collaboration_group_attachments a ON a.message_id=m.id
   WHERE m.group_id=$1 AND m.sender_id=$2 AND m.client_nonce=$3 AND a.filename=$4 AND a.content_type=$5 AND a.content=$6`,group,actor.ID,nonce,name,kind,data).Scan(&id,&created)
  if errors.Is(err,pgx.ErrNoRows){fail(w,409,"Message reference already used");return}
  if err!=nil{fail(w,503,"Unable to verify upload");return}
 }else if err!=nil{fail(w,503,"Unable to save message");return
 }else{
  if _,err=tx.Exec(ctx,"INSERT INTO collaboration_group_attachments(message_id,filename,content_type,content,size_bytes) VALUES($1,$2,$3,$4,$5)",id,name,kind,data,len(data));err!=nil{fail(w,503,"Unable to store attachment");return}
 }
 if tx.Commit(ctx)!=nil{fail(w,503,"Unable to complete upload");return}
 respond(w,201,map[string]any{"message":map[string]any{"id":id,"sender":actor.ID,"senderName":actor.Name,"text":body,"created_at":created,"attachment":groupAttachmentMetadata(group,id,name,kind,len(data))}})
}

