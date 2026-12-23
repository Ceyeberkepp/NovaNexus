package main

import (
 "crypto/sha256"
 "bytes"
 "fmt"
 "mime"
 "net/http"
 "strconv"
 "strings"
 "time"
)

func attachmentByteRange(header string,size int64)(start,end int64,partial bool,err error){
 if size<=0{return 0,0,false,fmt.Errorf("invalid size")}
 if header==""{return 0,size-1,false,nil}
 invalid:=fmt.Errorf("invalid range")
 if !strings.HasPrefix(header,"bytes=")||strings.Contains(header,","){return 0,0,false,invalid}
 left,right,ok:=strings.Cut(strings.TrimPrefix(header,"bytes="),"-")
 if !ok{return 0,0,false,invalid}
 if left==""{
  suffix,e:=strconv.ParseInt(right,10,64);if e!=nil||suffix<=0{return 0,0,false,invalid}
  if suffix>size{suffix=size};return size-suffix,size-1,true,nil
 }
 start,e:=strconv.ParseInt(left,10,64);if e!=nil||start<0||start>=size{return 0,0,false,invalid}
 end=size-1
 if right!=""{end,e=strconv.ParseInt(right,10,64);if e!=nil||end<start{return 0,0,false,invalid};if end>=size{end=size-1}}
 return start,end,true,nil
}

func (s *Server) resumableDownloadAPI(w http.ResponseWriter,r *http.Request){
 if r.Method!=http.MethodGet&&r.Method!=http.MethodHead{fail(w,405,"Method not allowed");return}
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 mid,err:=strconv.ParseInt(r.URL.Query().Get("id"),10,64);if err!=nil||mid<=0{fail(w,400,"Invalid attachment ID");return}
 ctx:=r.Context()
 var id,name string;var size int64
 err=s.db.QueryRow(ctx,`SELECT a.id::text,a.filename,a.total_bytes FROM attachment_uploads a
 JOIN direct_messages m ON m.id=a.completed_message_id WHERE m.id=$1 AND (m.sender_id=$2 OR m.recipient_id=$2)`,mid,u.ID).Scan(&id,&name,&size)
 if err!=nil{fail(w,404,"Attachment not found");return}
 etag:=`"`+id+`"`
 rangeHeader:=r.Header.Get("Range")
 if match:=r.Header.Get("If-Range");match!=""&&match!=etag{rangeHeader=""}
 start,end,partial,err:=attachmentByteRange(rangeHeader,size)
 if err!=nil{w.Header().Set("Content-Range",fmt.Sprintf("bytes */%d",size));fail(w,416,"Invalid byte range");return}
 w.Header().Set("Content-Type","application/octet-stream")
 w.Header().Set("Content-Disposition",mime.FormatMediaType("attachment",map[string]string{"filename":safeAttachmentName(name)}))
 w.Header().Set("Cache-Control","private, no-store")
 w.Header().Set("X-Content-Type-Options","nosniff")
 w.Header().Set("Accept-Ranges","bytes")
 w.Header().Set("ETag",etag)
 w.Header().Set("Content-Length",strconv.FormatInt(end-start+1,10))
 status:=200
 if partial{status=206;w.Header().Set("Content-Range",fmt.Sprintf("bytes %d-%d/%d",start,end,size))}
 if r.Method==http.MethodHead{w.WriteHeader(status);return}
 started:=false
 abortDownload:=func(){
  if started{panic(http.ErrAbortHandler)}
  for _,key:=range []string{"Content-Length","Content-Disposition","Content-Range","Content-Type","ETag"}{w.Header().Del(key)}
  fail(w,503,"Attachment temporarily unavailable")
 }
 controller:=http.NewResponseController(w)
 // Refresh the write deadline for each bounded chunk, without changing
 // server-wide deadlines or buffering the entire file.
 for index:=start/resumableChunkBytes;index<=end/resumableChunkBytes;index++{
  if ctx.Err()!=nil{return}
  var data,digest []byte
  if err=s.db.QueryRow(ctx,"SELECT content,sha256 FROM attachment_upload_chunks WHERE upload_id=$1::uuid AND chunk_index=$2",id,index).Scan(&data,&digest);err!=nil{abortDownload();return}
  offset,length,err:=resumableChunkBounds(size,index)
  sum:=sha256.Sum256(data)
  if err!=nil||int64(len(data))!=length||!bytes.Equal(sum[:],digest){abortDownload();return}
  if err=controller.SetWriteDeadline(time.Now().Add(2*time.Minute));err!=nil&&err!=http.ErrNotSupported{abortDownload();return}
  lo,hi:=int64(0),length
  if start>offset{lo=start-offset};if end+1<offset+length{hi=end+1-offset}
  if !started{w.WriteHeader(status);started=true}
  if _,err=w.Write(data[lo:hi]);err!=nil{panic(http.ErrAbortHandler)}
 }
}
