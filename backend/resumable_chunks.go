package main

import (
 "bytes"
 "crypto/sha256"
 "encoding/hex"
 "io"
 "net/http"
 "strconv"
 "time"
)

func validateUploadChunk(data []byte, expected int64, digest string) ([]byte,bool) {
 if int64(len(data))!=expected{return nil,false}
 provided,err:=hex.DecodeString(digest)
 if err!=nil||len(provided)!=sha256.Size{return nil,false}
 actual:=sha256.Sum256(data)
 return actual[:],bytes.Equal(provided,actual[:])
}

func (s *Server) resumableChunkAPI(w http.ResponseWriter,r *http.Request){
 if !resumableUploadsEnabled(){fail(w,404,"Not available");return}
 if r.Method!=http.MethodPut{fail(w,405,"Method not allowed");return}
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 id:=r.URL.Query().Get("id")
 index,err:=strconv.ParseInt(r.URL.Query().Get("index"),10,64)
 if err!=nil||index<0||len(id)!=36{fail(w,400,"Invalid chunk");return}
 ctx:=r.Context()
 var size int64
 if err=s.db.QueryRow(ctx,"SELECT total_bytes FROM attachment_uploads WHERE id::text=$1 AND owner_id=$2 AND completed_message_id IS NULL AND expires_at>NOW()",id,u.ID).Scan(&size);err!=nil{fail(w,404,"Upload not found");return}
 _,length,err:=resumableChunkBounds(size,index)
 if err!=nil{fail(w,400,"Invalid chunk index");return}
 if r.ContentLength>=0&&r.ContentLength!=length{fail(w,400,"Incorrect chunk length");return}
 controller:=http.NewResponseController(w)
 if err=controller.SetReadDeadline(time.Now().Add(2*time.Minute));err!=nil&&err!=http.ErrNotSupported{fail(w,503,"Upload unavailable");return}
 if err=controller.SetWriteDeadline(time.Now().Add(2*time.Minute+30*time.Second));err!=nil&&err!=http.ErrNotSupported{fail(w,503,"Upload unavailable");return}
 r.Body=http.MaxBytesReader(w,r.Body,length)
 defer r.Body.Close()
 data,err:=io.ReadAll(r.Body)
 if err!=nil{fail(w,400,"Chunk transfer incomplete or too large");return}
 digest,valid:=validateUploadChunk(data,length,r.Header.Get("X-Chunk-SHA256"))
 if !valid{fail(w,422,"Chunk length or checksum mismatch");return}
 // Do not hold a database transaction open while receiving network data.
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Upload unavailable");return};defer tx.Rollback(ctx)
 var currentSize int64
 if err=tx.QueryRow(ctx,"SELECT total_bytes FROM attachment_uploads WHERE id::text=$1 AND owner_id=$2 AND completed_message_id IS NULL AND expires_at>NOW() FOR UPDATE",id,u.ID).Scan(&currentSize);err!=nil||currentSize!=size{fail(w,404,"Upload not found");return}
 tag,err:=tx.Exec(ctx,"INSERT INTO attachment_upload_chunks(upload_id,chunk_index,content,sha256) VALUES($1::uuid,$2,$3,$4) ON CONFLICT DO NOTHING",id,index,data,digest)
 if err!=nil{fail(w,503,"Unable to store chunk");return}
 if tag.RowsAffected()==0{
  var saved []byte
  if err=tx.QueryRow(ctx,"SELECT sha256 FROM attachment_upload_chunks WHERE upload_id=$1::uuid AND chunk_index=$2",id,index).Scan(&saved);err!=nil{fail(w,503,"Unable to verify stored chunk");return}
  if !bytes.Equal(saved,digest){fail(w,409,"Chunk already stored with different content");return}
 }
 if _,err=tx.Exec(ctx,"UPDATE attachment_uploads SET updated_at=NOW(),expires_at=NOW()+INTERVAL '24 hours' WHERE id=$1::uuid",id);err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to commit chunk");return}
 respond(w,200,map[string]any{"index":index,"bytes":length,"received":true})
}
