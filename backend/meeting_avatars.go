package main

import (
 "net/http"
 "strconv"
 "strings"
)

// Workspace avatars are visible only to authenticated workspace users, using
// the same directory authorization as /api/users. No guest or public lookup.
func (s *Server) meetingAvatarsAPI(w http.ResponseWriter,r *http.Request){
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 var req struct{ IDs []string }
 if asJSON(r,&req)!=nil||len(req.IDs)>50||len(req.IDs)==0{fail(w,400,"Request 1–50 participant IDs");return}
 ids:=make([]int64,0,len(req.IDs))
 for _,raw:=range req.IDs{
  id,err:=strconv.ParseInt(raw,10,64)
  if err!=nil||id<=0||strconv.FormatInt(id,10)!=raw{fail(w,400,"Invalid participant ID");return}
  ids=append(ids,id)
 }
 rows,e:=s.db.Query(r.Context(), "SELECT id,COALESCE(avatar,'') FROM users WHERE active=TRUE AND id=ANY($1::bigint[])",ids)
 if e!=nil{fail(w,503,"Profile images unavailable");return};defer rows.Close()
 avatars:=map[string]string{}
 for rows.Next(){
  var id int64;var avatar string
  if rows.Scan(&id,&avatar)!=nil{fail(w,503,"Profile images unavailable");return}
  if len(avatar)<=60000&&(strings.HasPrefix(avatar,"data:image/png;base64,")||strings.HasPrefix(avatar,"data:image/jpeg;base64,")||strings.HasPrefix(avatar,"data:image/webp;base64,")){
   avatars[strconv.FormatInt(id,10)]=avatar
  }
 }
 if rows.Err()!=nil{fail(w,503,"Profile images unavailable");return}
 w.Header().Set("Cache-Control","no-store")
 respond(w,200,map[string]any{"avatars":avatars})
}
