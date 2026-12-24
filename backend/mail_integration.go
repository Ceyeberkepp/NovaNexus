package main

import (
 "crypto/rand"
 "encoding/json"
 "fmt"
 "math/big"
 "net/http"
 "regexp"
 "strings"
 "time"

 "github.com/jackc/pgx/v5"
)

// Nova Mail integration tokens are scoped solely to creating scheduled meetings.
// They are never accepted by who(), media endpoints or general workspace APIs.
var mailTokenFormat=regexp.MustCompile("^[a-f0-9]{64}$")
var mailRequestFormat=regexp.MustCompile("^[a-f0-9]{32,64}$")

type mailCreateRequest struct {RequestID,Title,Date,Time,Email string;Duration int}
func mailRequestDigest(c mailCreateRequest) string {
 // The request ID is the lookup key, not part of the canonical payload.
 c.RequestID="";c.Title=strings.TrimSpace(c.Title);c.Email=strings.ToLower(strings.TrimSpace(c.Email))
 data,_:=json.Marshal(c);return tokenHash(string(data))
}

func(s *Server) mailIntegrationSettings(w http.ResponseWriter,r *http.Request){
 w.Header().Set("Cache-Control","no-store")
 u,err:=s.who(r);if err!=nil||u.MustChange{fail(w,401,"Sign in required");return}
 switch r.Method{
 case "GET":
  var active bool
  err=s.db.QueryRow(r.Context(),"SELECT EXISTS(SELECT 1 FROM mail_integration_tokens t JOIN users u ON u.id=t.owner_id WHERE t.owner_id=$1 AND t.expires_at>now() AND t.credential_epoch=u.mail_credential_epoch AND u.active AND NOT u.must_change_password)",u.ID).Scan(&active)
  if err!=nil{fail(w,503,"Integration unavailable");return};respond(w,200,map[string]any{"active":active})
 case "POST":
  var c struct{Password,Code string}
  if asJSON(r,&c)!=nil||len(c.Password)>1024{fail(w,400,"Invalid request");return}
  if s.limited(r,"mail-integration:"+u.Email){fail(w,429,"Too many attempts");return}
  var hash string;var mfaEnabled bool;var epoch int64
  if err=s.db.QueryRow(r.Context(),"SELECT password_hash,mfa_enabled,mail_credential_epoch FROM users WHERE id=$1 AND active AND NOT must_change_password AND terms_version=$2",u.ID,termsVersion).Scan(&hash,&mfaEnabled,&epoch);err!=nil||!verifyPassword(c.Password,hash){fail(w,403,"Password verification failed");return}
  if mfaEnabled&&!s.verifySecondFactor(w,r,u.ID,c.Code){return}
  token:=randomHex(32)
  // Credential changes after verification must not produce a usable token.
  tag,err:=s.db.Exec(r.Context(),`INSERT INTO mail_integration_tokens(owner_id,token_hash,expires_at,credential_epoch)
   SELECT id,$2,now()+interval '30 days',mail_credential_epoch FROM users
   WHERE id=$1 AND mail_credential_epoch=$3 AND active AND NOT must_change_password AND terms_version=$4
   ON CONFLICT(owner_id) DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at,credential_epoch=excluded.credential_epoch
   WHERE mail_integration_tokens.credential_epoch<=excluded.credential_epoch`,u.ID,tokenHash(token),epoch,termsVersion)
  if err!=nil{fail(w,503,"Integration unavailable");return}
  if tag.RowsAffected()!=1{fail(w,409,"Account security changed. Sign in and try again.");return}
  s.audit(r,u.ID,"mail.integration.token.created","30 day scheduling token")
  respond(w,201,map[string]any{"token":token,"expiresInDays":30})
 case "DELETE":
  _,err=s.db.Exec(r.Context(),"DELETE FROM mail_integration_tokens WHERE owner_id=$1",u.ID)
  if err!=nil{fail(w,503,"Integration unavailable");return};s.audit(r,u.ID,"mail.integration.token.revoked","");respond(w,200,map[string]any{"ok":true})
 default:fail(w,405,"Method not allowed")
 }
}
func(s *Server) mailIntegrationCreate(w http.ResponseWriter,r *http.Request){
 w.Header().Set("Cache-Control","no-store")
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 token,ok:=strings.CutPrefix(r.Header.Get("Authorization"),"Bearer ")
 if !ok||!mailTokenFormat.MatchString(token){fail(w,401,"Integration authorization required");return}
 var c mailCreateRequest
 if asJSON(r,&c)!=nil{fail(w,400,"Invalid meeting");return}
 c.Title=strings.TrimSpace(c.Title);c.Email=strings.ToLower(strings.TrimSpace(c.Email))
 if !mailRequestFormat.MatchString(c.RequestID)||len(c.Title)<1||len(c.Title)>160||len(c.Email)<1||len(c.Email)>254||c.Duration<15||c.Duration>1440{fail(w,400,"Invalid meeting");return}
 digest:=mailRequestDigest(c)
 if _,e:=time.Parse("2006-01-02",c.Date);e!=nil{fail(w,400,"Invalid date");return}
 if _,e:=time.Parse("15:04",c.Time);e!=nil{fail(w,400,"Invalid time");return}
 ctx:=r.Context();tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Integration unavailable");return};defer tx.Rollback(ctx)
 var owner int64
 err=tx.QueryRow(ctx,`SELECT u.id FROM mail_integration_tokens t JOIN users u ON u.id=t.owner_id
 WHERE t.token_hash=$1 AND t.expires_at>now() AND u.active AND NOT u.must_change_password AND u.terms_version=$2 AND lower(u.email)=lower($3) AND t.credential_epoch=u.mail_credential_epoch FOR UPDATE OF t FOR SHARE OF u`,tokenHash(token),termsVersion,c.Email).Scan(&owner)
 if err!=nil{fail(w,401,"Integration authorization unavailable");return}
 var id int64;var room,previousDigest string
 err=tx.QueryRow(ctx,"SELECT event_id,room,request_hash FROM mail_integration_requests WHERE owner_id=$1 AND request_id=$2",owner,c.RequestID).Scan(&id,&room,&previousDigest)
 if err==nil{if previousDigest!=digest{fail(w,409,"Request ID already used for a different meeting");return};respond(w,200,map[string]any{"eventId":id,"urlPath":"/"+room});return}
 if err!=pgx.ErrNoRows{fail(w,503,"Integration unavailable");return}
 var count int
 if err=tx.QueryRow(ctx,"SELECT count(*) FROM mail_integration_requests WHERE owner_id=$1 AND created_at>now()-interval '1 hour'",owner).Scan(&count);err!=nil||count>=30{fail(w,429,"Integration scheduling limit");return}
 for i:=0;i<16;i++{
  n,e:=rand.Int(rand.Reader,big.NewInt(90000000));if e!=nil{fail(w,503,"Unable to reserve room");return}
  candidate:=fmt.Sprintf("%08d",n.Int64()+10000000)
  err=tx.QueryRow(ctx,"INSERT INTO meeting_rooms(room,owner_id,kind) VALUES($1,$2,'normal') ON CONFLICT DO NOTHING RETURNING room",candidate,owner).Scan(&room)
  if err==nil{break};if err!=pgx.ErrNoRows{fail(w,503,"Unable to reserve room");return}
 }
 if room==""{fail(w,503,"Unable to reserve room");return}
 err=tx.QueryRow(ctx,"INSERT INTO calendar_events(owner_id,title,event_date,event_time,duration_minutes,event_type,meeting_room,attendees) VALUES($1,$2,$3,$4,$5,'work',$6,'{}'::text[]) RETURNING id",owner,c.Title,c.Date,c.Time,c.Duration,room).Scan(&id)
 if err!=nil{fail(w,503,"Unable to schedule meeting");return}
 if _,err=tx.Exec(ctx,"INSERT INTO mail_integration_requests(owner_id,request_id,event_id,room,request_hash) VALUES($1,$2,$3,$4,$5)",owner,c.RequestID,id,room,digest);err!=nil{fail(w,503,"Unable to schedule meeting");return}
 if err=tx.Commit(ctx);err!=nil{fail(w,503,"Unable to schedule meeting");return}
 s.audit(r,owner,"mail.integration.meeting.created",room);respond(w,201,map[string]any{"eventId":id,"urlPath":"/"+room})
}
