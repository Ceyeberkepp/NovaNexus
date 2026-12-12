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
 var room,hash,sealed string
 lookup:=func()error{return s.db.QueryRow(ctx,"SELECT room,guest_password_hash,personal_password_ciphertext FROM meeting_rooms WHERE owner_id=$1 AND personal AND NOT closed",u.ID).Scan(&room,&hash,&sealed)}
 send:=func(status int){
  data:=map[string]any{"room":room,"urlPath":"/"+room,"passwordProtected":hash!="","passwordRevealable":sealed!=""}
  if r.Method=="GET"&&r.URL.Query().Get("reveal")=="1"&&sealed!=""{
   password,err:=openPersonalPassword(room,u.ID,sealed)
   if err!=nil||!verifyPassword(password,hash){fail(w,409,"Stored password cannot be revealed. Set a new password.");return}
   data["password"]=password
  }
  respond(w,status,data)
 }
 e=lookup()
 if e!=nil&&!errors.Is(e,pgx.ErrNoRows){fail(w,503,"Personal meeting unavailable");return}
 exists:=e==nil
 if r.Method=="GET"{if exists{send(200)}else{respond(w,200,map[string]any{"room":nil})};return}
 var req struct{Password string;Action string}
 if asJSON(r,&req)!=nil{fail(w,400,"Invalid personal meeting request");return}
 if req.Action!=""&&req.Action!="create"&&req.Action!="change"&&req.Action!="regenerate"{fail(w,400,"Unknown personal meeting action");return}
 if exists&&(req.Action==""||req.Action=="create"){send(200);return}
 if !exists&&(req.Action=="change"||req.Action=="regenerate"){fail(w,404,"Create your personal meeting first");return}
 password:=req.Password
 if req.Action=="regenerate"||(!exists&&password==""){password,e=randomPersonalPassword();if e!=nil{fail(w,503,"Unable to generate password");return}}
 if len(password)<8||len(password)>128{fail(w,400,"Choose a personal meeting password of 8–128 characters");return}
 hash=passwordHash(password)
 if exists{
  sealed,e=sealPersonalPassword(room,u.ID,password);if e!=nil{fail(w,503,"Password encryption unavailable");return}
  result,err:=s.db.Exec(ctx,"UPDATE meeting_rooms SET guest_password_hash=$1,personal_password_ciphertext=$2 WHERE room=$3 AND owner_id=$4 AND personal AND NOT closed",hash,sealed,room,u.ID)
  if err!=nil||result.RowsAffected()!=1{fail(w,503,"Unable to update personal password");return};send(200);return
 }
 for i:=0;i<16;i++{
  n,err:=rand.Int(rand.Reader,big.NewInt(90000000));if err!=nil{break}
  candidate:=fmt.Sprintf("%08d",n.Int64()+10000000)
  sealed,e=sealPersonalPassword(candidate,u.ID,password);if e!=nil{fail(w,503,"Password encryption unavailable");return}
  e=s.db.QueryRow(ctx,"INSERT INTO meeting_rooms(room,owner_id,kind,personal,guest_password_hash,personal_password_ciphertext) VALUES($1,$2,'normal',TRUE,$3,$4) ON CONFLICT DO NOTHING RETURNING room",candidate,u.ID,hash,sealed).Scan(&room)
  if e==nil{send(201);return}
  if !errors.Is(e,pgx.ErrNoRows){break}
  e=lookup();if e==nil{send(200);return};if !errors.Is(e,pgx.ErrNoRows){break}
 }
 fail(w,503,"Unable to reserve personal meeting")
}
