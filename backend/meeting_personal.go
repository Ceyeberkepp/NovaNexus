package main
import (
 "crypto/rand"
 "fmt"
 "math/big"
 "net/http"
 "errors"
 "github.com/jackc/pgx/v5"
)
func (s *Server) personalMeetingAPI(w http.ResponseWriter,r *http.Request){
 if r.Method!="GET"&&r.Method!="POST"{fail(w,405,"Method not allowed");return}
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 w.Header().Set("Cache-Control","no-store")
 ctx:=r.Context()
 var room,hash string
 lookup:=func()error{return s.db.QueryRow(ctx,"SELECT room,guest_password_hash FROM meeting_rooms WHERE owner_id=$1 AND personal AND NOT closed",u.ID).Scan(&room,&hash)}
 send:=func(status int){respond(w,status,map[string]any{"room":room,"urlPath":"/"+room,"passwordProtected":hash!=""})}
 e=lookup()
 if e==nil{send(200);return}
 if !errors.Is(e,pgx.ErrNoRows){fail(w,503,"Personal meeting unavailable");return}
 if r.Method=="GET"{respond(w,200,map[string]any{"room":nil});return}
 var req struct{Password string}
 if asJSON(r,&req)!=nil||len(req.Password)<8||len(req.Password)>128{fail(w,400,"Choose a personal meeting password of 8–128 characters");return}
 password:=passwordHash(req.Password)
 for i:=0;i<16;i++{
  n,err:=rand.Int(rand.Reader,big.NewInt(90000000));if err!=nil{break}
  candidate:=fmt.Sprintf("%08d",n.Int64()+10000000)
  e=s.db.QueryRow(ctx,"INSERT INTO meeting_rooms(room,owner_id,kind,personal,guest_password_hash) VALUES($1,$2,'normal',TRUE,$3) ON CONFLICT DO NOTHING RETURNING room",candidate,u.ID,password).Scan(&room)
  if e==nil{hash=password;send(201);return}
  if !errors.Is(e,pgx.ErrNoRows){break}
  e=lookup();if e==nil{send(200);return};if !errors.Is(e,pgx.ErrNoRows){break}
 }
 fail(w,503,"Unable to reserve personal meeting")
}
