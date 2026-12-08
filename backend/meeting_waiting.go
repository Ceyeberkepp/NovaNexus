package main

import (
 "crypto/sha256"
 "encoding/hex"
 "errors"
 "net/http"
 "github.com/jackc/pgx/v5"
)

func waitingSecretHash(key string) string {
 sum:=sha256.Sum256([]byte(key))
 return hex.EncodeToString(sum[:])
}

// Waiting credentials are not LiveKit tokens. A secret binds the subsequent
// join to the applicant; only the meeting owner can decide admission.
func (s *Server) meetingWaitingApproval(w http.ResponseWriter,r *http.Request,room,name,passwordVersion,key string,userID *int64) (string,bool) {
 w.Header().Set("Cache-Control","no-store")
 ctx:=r.Context()
 if key=="" {
  id,secret:=randomHex(16),randomHex(32)
  tx,err:=s.db.Begin(ctx)
  if err!=nil{fail(w,503,"Waiting room unavailable");return "",false}
  defer tx.Rollback(ctx)
  var current string
  if tx.QueryRow(ctx,"SELECT guest_password_hash FROM meeting_rooms WHERE room=$1 AND closed=FALSE FOR UPDATE",room).Scan(&current)!=nil||current!=passwordVersion||current==""{fail(w,409,"Meeting security changed. Please join again");return "",false}
  if _,err=tx.Exec(ctx,"DELETE FROM meeting_waiting_requests WHERE room=$1 AND expires_at<=NOW()",room);err!=nil{fail(w,503,"Waiting room unavailable");return "",false}
  var count int
  if tx.QueryRow(ctx,"SELECT COUNT(*) FROM meeting_waiting_requests WHERE room=$1 AND state='pending' AND password_version=$2",room,passwordVersion).Scan(&count)!=nil{fail(w,503,"Waiting room unavailable");return "",false}
  if count>=1000{fail(w,429,"Waiting room is full");return "",false}
  _,err=tx.Exec(ctx,"INSERT INTO meeting_waiting_requests(id,room,secret_hash,user_id,name,password_version,expires_at) VALUES($1,$2,$3,$4,$5,$6,NOW()+INTERVAL '30 minutes')",id,room,waitingSecretHash(secret),userID,name,passwordVersion)
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Waiting room unavailable");return "",false}
  respond(w,202,map[string]any{"waiting":true,"waitingKey":secret});return "",false
 }
 if len(key)!=64{fail(w,400,"Invalid waiting request");return "",false}
 var id,state string
 err:=s.db.QueryRow(ctx,`SELECT w.id,w.state FROM meeting_waiting_requests w JOIN meeting_rooms m ON m.room=w.room
 WHERE w.room=$1 AND w.secret_hash=$2 AND w.user_id IS NOT DISTINCT FROM $3::bigint
 AND (w.user_id IS NOT NULL OR w.name=$4) AND w.password_version=m.guest_password_hash AND m.closed=FALSE
 AND w.expires_at>NOW()`,room,waitingSecretHash(key),userID,name).Scan(&id,&state)
 if errors.Is(err,pgx.ErrNoRows){fail(w,410,"Waiting request expired or meeting security changed. Please join again");return "",false}
 if err!=nil{fail(w,503,"Waiting room unavailable");return "",false}
 switch state {
 case "pending":respond(w,202,map[string]any{"waiting":true,"waitingKey":key})
 case "admitted":return id,true
 default:fail(w,403,"The host did not admit you to this meeting")
 }
 return "",false
}

func (s *Server) meetingWaitingAPI(w http.ResponseWriter,r *http.Request) {
 w.Header().Set("Cache-Control","no-store")
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 var req struct{Room string;ID string;Action string}
 if r.Method=="GET"{req.Room=r.URL.Query().Get("room")}else if r.Method=="POST"{
  if asJSON(r,&req)!=nil{fail(w,400,"Invalid waiting room request");return}
 }else{fail(w,405,"Method not allowed");return}
 if !eightDigitRoom.MatchString(req.Room){fail(w,400,"Invalid meeting ID");return}
 var owner int64
 if s.db.QueryRow(r.Context(),"SELECT owner_id FROM meeting_rooms WHERE room=$1 AND kind='normal' AND closed=FALSE",req.Room).Scan(&owner)!=nil||owner!=u.ID{fail(w,403,"Only the meeting host can manage admission");return}
 if r.Method=="GET" {
  rows,err:=s.db.Query(r.Context(),`SELECT w.id,w.name,w.user_id IS NULL FROM meeting_waiting_requests w JOIN meeting_rooms m ON m.room=w.room WHERE w.room=$1 AND m.owner_id=$2 AND m.closed=FALSE AND w.password_version=m.guest_password_hash AND w.state='pending' AND w.expires_at>NOW() ORDER BY w.created_at`,req.Room,u.ID)
  if err!=nil{fail(w,503,"Waiting room unavailable");return};defer rows.Close()
  items:=make([]map[string]any,0)
  for rows.Next(){var id,name string;var guest bool;if rows.Scan(&id,&name,&guest)!=nil{fail(w,503,"Waiting room unavailable");return};items=append(items,map[string]any{"id":id,"name":name,"guest":guest})}
  if rows.Err()!=nil{fail(w,503,"Waiting room unavailable");return}
  respond(w,200,map[string]any{"waiting":items});return
 }
 if len(req.ID)!=32||(req.Action!="admit"&&req.Action!="deny"){fail(w,400,"Invalid admission decision");return}
 state:="denied";if req.Action=="admit"{state="admitted"}
 result,err:=s.db.Exec(r.Context(),`UPDATE meeting_waiting_requests w SET state=$1,
 expires_at=CASE WHEN $1='admitted' AND w.user_id IS NOT NULL THEN NOW()+INTERVAL '12 hours' ELSE NOW()+INTERVAL '10 minutes' END
 FROM meeting_rooms m WHERE w.room=m.room AND m.owner_id=$2 AND m.closed=FALSE AND w.room=$3 AND w.id=$4 AND w.state='pending' AND w.expires_at>NOW() AND w.password_version=m.guest_password_hash`,state,u.ID,req.Room,req.ID)
 if err!=nil{fail(w,503,"Unable to update admission");return}
 if result.RowsAffected()==0{fail(w,409,"Request is no longer waiting");return}
 respond(w,200,map[string]any{"ok":true})
}

func (s *Server) cancelMeetingWaitingAPI(w http.ResponseWriter,r *http.Request) {
 w.Header().Set("Cache-Control","no-store")
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 var req struct{Room string;WaitingKey string}
 if asJSON(r,&req)!=nil||!eightDigitRoom.MatchString(req.Room)||len(req.WaitingKey)!=64{fail(w,400,"Invalid waiting request");return}
 _,err:=s.db.Exec(r.Context(),"UPDATE meeting_waiting_requests SET state='cancelled',expires_at=NOW() WHERE room=$1 AND secret_hash=$2 AND state IN ('pending','admitted')",req.Room,waitingSecretHash(req.WaitingKey))
 if err!=nil{fail(w,503,"Unable to cancel request");return}
 respond(w,200,map[string]any{"ok":true})
}
