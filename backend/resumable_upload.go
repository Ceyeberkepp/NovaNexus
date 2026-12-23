package main

import (
 "context"
 "net/http"
 "os"
 "strconv"
 "time"
 "github.com/jackc/pgx/v5"
)

// Do not expose incomplete large attachment functionality until storage,
// finalization and download support are available and validated.
func resumableUploadsEnabled() bool {return os.Getenv("NEXUS_RESUMABLE_UPLOADS")=="true"}

func (s *Server) resumableUploadAPI(w http.ResponseWriter,r *http.Request){
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 if r.Method==http.MethodGet&&r.URL.Query().Get("id")==""{
  quota,err:=strconv.ParseInt(os.Getenv("NEXUS_RESUMABLE_QUOTA_BYTES"),10,64)
  enabled:=resumableUploadsEnabled()&&err==nil&&quota>0
  var maximum int64=0
  if enabled{maximum=45000000000;if quota<maximum{maximum=quota}}
  respond(w,200,map[string]any{"enabled":enabled,"maxBytes":maximum});return
 }
 if !resumableUploadsEnabled(){fail(w,404,"Not available");return}
 ctx:=r.Context()
 switch r.Method{
 case http.MethodPost:
  var req struct{Action string `json:"action"`;ID string `json:"id"`;Peer int64 `json:"peer"`;Name string `json:"name"`;Size int64 `json:"size"`}
  if asJSON(r,&req)!=nil{fail(w,400,"Invalid upload request");return}
  switch req.Action{
  case "start":
   count,err:=resumableChunkCount(req.Size)
   if err!=nil||req.Peer<=0||req.Peer==u.ID{fail(w,400,"Invalid file size or recipient");return}
   tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Upload unavailable");return};defer tx.Rollback(ctx)
   // Serialize reservations globally. A bounded, explicit operator quota is
   // required; it is not a substitute for physical filesystem monitoring.
   quota,err:=strconv.ParseInt(os.Getenv("NEXUS_RESUMABLE_QUOTA_BYTES"),10,64)
   if err!=nil||quota<=0{fail(w,503,"Upload storage quota not configured");return}
   if _,err=tx.Exec(ctx,"SELECT pg_advisory_xact_lock(73189247)");err!=nil{fail(w,503,"Upload unavailable");return}
   if _,err=tx.Exec(ctx,"DELETE FROM attachment_uploads WHERE completed_message_id IS NULL AND expires_at<=NOW()");err!=nil{fail(w,503,"Upload unavailable");return}
   var reserved int64
   if err=tx.QueryRow(ctx,"SELECT COALESCE(sum(total_bytes),0)::bigint FROM attachment_uploads").Scan(&reserved);err!=nil{fail(w,503,"Upload unavailable");return}
   if reserved>quota||req.Size>quota-reserved{fail(w,507,"Upload storage quota exceeded");return}
   var peerActive bool
   if err=tx.QueryRow(ctx,"SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND active=TRUE)",req.Peer).Scan(&peerActive);err!=nil||!peerActive{fail(w,404,"Recipient not found");return}
   var pending int
   if err=tx.QueryRow(ctx,"SELECT count(*) FROM attachment_uploads WHERE owner_id=$1 AND completed_message_id IS NULL",u.ID).Scan(&pending);err!=nil{fail(w,503,"Upload unavailable");return}
   if pending>=3{fail(w,429,"Too many pending uploads");return}
   var id string
   var expiry time.Time
   err=tx.QueryRow(ctx,"INSERT INTO attachment_uploads(id,owner_id,recipient_id,filename,total_bytes,expires_at) VALUES(gen_random_uuid(),$1,$2,$3,$4,NOW()+INTERVAL '24 hours') RETURNING id::text,expires_at",u.ID,req.Peer,safeAttachmentName(req.Name),req.Size).Scan(&id,&expiry)
   if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to reserve upload");return}
   respond(w,201,map[string]any{"id":id,"peer":req.Peer,"size":req.Size,"chunkBytes":resumableChunkBytes,"chunkCount":count,"expiresAt":expiry})
  case "complete":
   s.finalizeResumableUpload(w,r,u.ID,req.ID)
  case "cancel":
   tag,err:=s.db.Exec(ctx,"DELETE FROM attachment_uploads WHERE id::text=$1 AND owner_id=$2 AND completed_message_id IS NULL",req.ID,u.ID)
   if err!=nil{fail(w,503,"Upload unavailable");return}
   if tag.RowsAffected()==0{fail(w,404,"Upload not found");return}
   respond(w,200,map[string]any{"canceled":true})
  default:fail(w,400,"Invalid action")
  }
 case http.MethodGet:
  s.resumableUploadStatus(ctx,w,r.URL.Query().Get("id"),u.ID)
 default:fail(w,405,"Method not allowed")
 }
}

func (s *Server) resumableUploadStatus(ctx context.Context,w http.ResponseWriter,id string,owner int64){
 tx,err:=s.db.BeginTx(ctx,pgx.TxOptions{IsoLevel:pgx.RepeatableRead,AccessMode:pgx.ReadOnly})
 if err!=nil{fail(w,503,"Upload unavailable");return};defer tx.Rollback(ctx)
 var size,peer int64;var expiry time.Time;var completed *int64
 err=tx.QueryRow(ctx,"SELECT total_bytes,recipient_id,expires_at,completed_message_id FROM attachment_uploads WHERE id::text=$1 AND owner_id=$2 AND (completed_message_id IS NOT NULL OR expires_at>NOW())",id,owner).Scan(&size,&peer,&expiry,&completed)
 if err!=nil{fail(w,404,"Upload not found");return}
 count,_:=resumableChunkCount(size)
 // Completed sessions still return verified chunk hashes so clients can distinguish a different local file from a lost completion response.
 rows,err:=tx.Query(ctx,"SELECT chunk_index,encode(sha256,'hex') FROM attachment_upload_chunks WHERE upload_id::text=$1 ORDER BY chunk_index",id)
 if err!=nil{fail(w,503,"Upload unavailable");return};defer rows.Close()
 chunks:=make([]int,0)
 hashes:=make(map[int]string)
 for rows.Next(){var index int;var hash string;if rows.Scan(&index,&hash)!=nil{fail(w,503,"Upload unavailable");return};chunks=append(chunks,index);hashes[index]=hash}
 if rows.Err()!=nil{fail(w,503,"Upload unavailable");return}
 respond(w,200,map[string]any{"id":id,"peer":peer,"size":size,"chunkBytes":resumableChunkBytes,"chunkCount":count,"received":chunks,"hashes":hashes,"completed":completed!=nil,"expiresAt":expiry})
}
