package main

import (
 "net/http"
 "strconv"
 "time"
)

// Publish only after every expected chunk is stored with the exact length.
// All chunk mutations lock the same upload row, so finalization cannot race
// a write or cancellation. The payload stays in bounded chunk storage.
func (s *Server) finalizeResumableUpload(w http.ResponseWriter,r *http.Request,owner int64,id string){
 if len(id)!=36{fail(w,400,"Invalid upload ID");return}
 ctx:=r.Context()
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Upload unavailable");return};defer tx.Rollback(ctx)
 var size,peer int64
 var name string
 var expiry time.Time
 var messageID *int64
 err=tx.QueryRow(ctx,"SELECT total_bytes,recipient_id,filename,expires_at,completed_message_id FROM attachment_uploads WHERE id::text=$1 AND owner_id=$2 FOR UPDATE",id,owner).Scan(&size,&peer,&name,&expiry,&messageID)
 if err!=nil{fail(w,404,"Upload not found");return}
 var mid int64
 var created time.Time
 if messageID!=nil{
  mid=*messageID
  if err=tx.QueryRow(ctx,"SELECT created_at FROM direct_messages WHERE id=$1",mid).Scan(&created);err!=nil{fail(w,503,"Message unavailable");return}
 }else{
  if !expiry.After(time.Now()){fail(w,410,"Upload expired");return}
  expected,err:=resumableChunkCount(size);if err!=nil{fail(w,503,"Invalid upload state");return}
  var count,total,invalid int64
  err=tx.QueryRow(ctx,`SELECT count(*),COALESCE(sum(octet_length(content)),0)::bigint,
 count(*) FILTER (WHERE chunk_index >= $2 OR octet_length(content) <> LEAST($3::bigint,$4::bigint-chunk_index::bigint*$3::bigint))
 FROM attachment_upload_chunks WHERE upload_id=$1::uuid`,id,expected,resumableChunkBytes,size).Scan(&count,&total,&invalid)
  if err!=nil{fail(w,503,"Unable to verify upload");return}
  if count!=expected||total!=size||invalid!=0{fail(w,409,"Upload is incomplete");return}
  var active bool
  if err=tx.QueryRow(ctx,"SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND active=TRUE)",peer).Scan(&active);err!=nil||!active{fail(w,404,"Recipient not found");return}
  if err=tx.QueryRow(ctx,"INSERT INTO direct_messages(sender_id,recipient_id,body) VALUES($1,$2,$3) RETURNING id,created_at",owner,peer,"Attachment: "+name).Scan(&mid,&created);err!=nil{fail(w,503,"Unable to publish upload");return}
  if _,err=tx.Exec(ctx,"UPDATE attachment_uploads SET completed_message_id=$2,updated_at=NOW() WHERE id=$1::uuid",id,mid);err!=nil{fail(w,503,"Unable to publish upload");return}
 }
 if tx.Commit(ctx)!=nil{fail(w,503,"Unable to complete upload");return}
 respond(w,200,map[string]any{"message":map[string]any{"id":mid,"sender":owner,"text":"Attachment: "+name,"created_at":created,"attachment":map[string]any{"name":name,"size":size,"type":"application/octet-stream","url":"/api/messages/uploads/download?id="+strconv.FormatInt(mid,10)}}})
}
