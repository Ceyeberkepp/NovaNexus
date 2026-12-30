package main

import (
 "context"
 "crypto/rand"
 "crypto/sha256"
 "crypto/subtle"
 "encoding/hex"
 "encoding/json"
 "errors"
 "fmt"
 "log"
 "net"
 "net/http"
 "mime"
 "net/url"
 "os"
 "path/filepath"
 "strconv"
 "strings"
 "sync"
 "time"

 "github.com/jackc/pgx/v5"
 "github.com/jackc/pgx/v5/pgxpool"
 "golang.org/x/crypto/argon2"
)

const cookieName = "novanexus_session"

type Server struct { db *pgxpool.Pool; secure bool; limitMu sync.Mutex; attempts map[string][]time.Time; visitMu sync.Mutex; visitors map[string]visitorWindow }
type User struct { ID int64; Name, Email, Username, Role string; JobTitle, Birthday, Avatar, TermsVersion string; MustChange bool; MFAEnabled bool }
type credentials struct { Email, Password, Code string }

func validUsername(name string) bool {
 if len(name)<3||len(name)>32{return false}
 for _,c:=range name {if !(c>='a'&&c<='z'||c>='0'&&c<='9'||c=='_'||c=='-'){return false}}
 return true
}
func generatedUsername(email string) string {
 local:=strings.SplitN(strings.ToLower(strings.TrimSpace(email)),"@",2)[0]
 filtered:=strings.Builder{}
 for _,c:=range local{if c>='a'&&c<='z'||c>='0'&&c<='9'||c=='_'||c=='-' {filtered.WriteRune(c)}}
 candidate:=filtered.String()
 if len(candidate)<3||len(candidate)>25||candidate=="admin"{return "member_"+randomHex(5)}
 return candidate+"_"+randomHex(3)
}
func randomHex(n int) string { b:=make([]byte,n); if _,err:=rand.Read(b);err!=nil {panic(err)};return hex.EncodeToString(b) }
func tokenHash(s string) string { sum:=sha256.Sum256([]byte(s)); return hex.EncodeToString(sum[:]) }
func passwordHash(p string) string {
 salt:=make([]byte,16);if _,e:=rand.Read(salt);e!=nil {panic(e)}
 return fmt.Sprintf("%s:%s",hex.EncodeToString(salt),hex.EncodeToString(argon2.IDKey([]byte(p),salt,3,64*1024,4,32)))
}
func verifyPassword(p,stored string) bool {
 parts:=strings.Split(stored,":");if len(parts)!=2{return false}
 salt,e:=hex.DecodeString(parts[0]);if e!=nil||len(salt)!=16{return false}
 expected,e:=hex.DecodeString(parts[1]);if e!=nil||len(expected)!=32{return false}
 actual:=argon2.IDKey([]byte(p),salt,3,64*1024,4,32)
 return subtle.ConstantTimeCompare(actual,expected)==1
}
func respond(w http.ResponseWriter,status int,body any) {w.Header().Set("Content-Type","application/json");w.Header().Set("Cache-Control","no-store");w.WriteHeader(status);_ =json.NewEncoder(w).Encode(body)}
func fail(w http.ResponseWriter,code int,message string) {respond(w,code,map[string]any{"error":message})}
func asJSON(r *http.Request,out any) error {r.Body=http.MaxBytesReader(nil,r.Body,16*1024);defer r.Body.Close();return json.NewDecoder(r.Body).Decode(out)}
func (u User) data() map[string]any {return map[string]any{"id":u.ID,"name":u.Name,"email":u.Email,"username":u.Username,"role":u.Role,"jobTitle":u.JobTitle,"birthday":u.Birthday,"avatar":u.Avatar,"mfa_enabled":u.MFAEnabled,"must_change_password":u.MustChange,"terms_required":u.TermsVersion!=termsVersion}}
func cookie(token string,secure bool,maxAge int) *http.Cookie {return &http.Cookie{Name:cookieName,Value:token,Path:"/",HttpOnly:true,Secure:secure,SameSite:http.SameSiteStrictMode,MaxAge:maxAge}}
func (s *Server) who(r *http.Request) (User,error) {
 c,err:=r.Cookie(cookieName);if err!=nil||len(c.Value)!=64{return User{},errors.New("not authenticated")}
 var u User
 err=s.db.QueryRow(r.Context(),`SELECT u.id,u.name,u.email,u.username,u.role,u.must_change_password,u.mfa_enabled,COALESCE(u.job_title,''),COALESCE(u.birthday,''),COALESCE(u.avatar,''),COALESCE(u.terms_version,'') FROM sessions ss JOIN users u ON ss.user_id=u.id WHERE ss.token_hash=$1 AND ss.expires_at>NOW() AND u.active=TRUE`,tokenHash(c.Value)).Scan(&u.ID,&u.Name,&u.Email,&u.Username,&u.Role,&u.MustChange,&u.MFAEnabled,&u.JobTitle,&u.Birthday,&u.Avatar,&u.TermsVersion)
 if err==nil&&u.TermsVersion!=termsVersion {
  switch r.URL.Path {
   case "/api/auth/change-password","/api/auth/me","/api/auth/logout","/api/terms":
   default:return User{},errors.New("Terms of Use acknowledgment required")
  }
 }
 return u,err
}
func (s *Server) limited(r *http.Request, account string) bool {
 host,_,e:=net.SplitHostPort(r.RemoteAddr);if e!=nil {host=r.RemoteAddr}
 host = host + "|" + strings.ToLower(strings.TrimSpace(account))
 now:=time.Now();s.limitMu.Lock();defer s.limitMu.Unlock()
 recent:=s.attempts[host][:0];for _,t:=range s.attempts[host] {if now.Sub(t)<15*time.Minute {recent=append(recent,t)}}
 if len(recent)>=10{s.attempts[host]=recent;return true}
 s.attempts[host]=append(recent,now)
 if len(s.attempts)>10000 {for k,v:=range s.attempts {if len(v)==0||now.Sub(v[len(v)-1])>15*time.Minute {delete(s.attempts,k)}}}
 return false
}
func (s *Server) login(w http.ResponseWriter,r *http.Request) {
 var c credentials;if asJSON(r,&c)!=nil||len(c.Email)>254||len(c.Password)>1024 {fail(w,400,"Invalid credentials");return}
 if s.limited(r,c.Email){fail(w,429,"Too many attempts");return}
 var u User;var stored string
 err:=s.db.QueryRow(r.Context(),`SELECT id,name,email,username,role,must_change_password,password_hash,mfa_enabled,COALESCE(job_title,''),COALESCE(birthday,''),COALESCE(avatar,''),COALESCE(terms_version,'') FROM users WHERE (lower(email)=lower($1) OR lower(username)=lower($1)) AND active=TRUE`,strings.TrimSpace(c.Email)).Scan(&u.ID,&u.Name,&u.Email,&u.Username,&u.Role,&u.MustChange,&stored,&u.MFAEnabled,&u.JobTitle,&u.Birthday,&u.Avatar,&u.TermsVersion)
 if err!=nil||!verifyPassword(c.Password,stored){fail(w,401,"Invalid credentials");return}
 if u.MFAEnabled&&!s.verifySecondFactor(w,r,u.ID,c.Code){return}
 token:=randomHex(32)
 var durationText string
 if e:=s.db.QueryRow(r.Context(),"SELECT value FROM app_settings WHERE name='session_minutes'").Scan(&durationText);e!=nil{fail(w,503,"Session policy unavailable");return}
 minutes,e:=strconv.Atoi(durationText)
 if e!=nil||minutes<5||minutes>480{fail(w,503,"Invalid session policy");return}
 expires:=time.Now().Add(time.Duration(minutes)*time.Minute)
 if _,e:=s.db.Exec(r.Context(),"INSERT INTO sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)",tokenHash(token),u.ID,expires);e!=nil {fail(w,500,"Unable to create session");return}
 http.SetCookie(w,cookie(token,s.secure,minutes*60))
 s.audit(r,u.ID,"auth.login",u.Email)
 respond(w,200,map[string]any{"user":u.data()})
}
func (s *Server) me(w http.ResponseWriter,r *http.Request) {
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 respond(w,200,map[string]any{"user":u.data()})
}
func (s *Server) changePassword(w http.ResponseWriter,r *http.Request) {
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if s.limited(r,u.Email){fail(w,429,"Too many attempts");return}
 var c struct {CurrentPassword,NewPassword string}
 if asJSON(r,&c)!=nil||len(c.NewPassword)<8||len(c.NewPassword)>1024||c.NewPassword==c.CurrentPassword||c.NewPassword=="admin" {fail(w,400,"Choose a different password with at least 8 characters");return}
 var stored string
 if e:=s.db.QueryRow(r.Context(),"SELECT password_hash FROM users WHERE id=$1",u.ID).Scan(&stored);e!=nil||!verifyPassword(c.CurrentPassword,stored) {fail(w,401,"Current password incorrect");return}
 tx,e:=s.db.Begin(r.Context());if e!=nil{fail(w,500,"Database unavailable");return};defer tx.Rollback(r.Context())
 if _,e=tx.Exec(r.Context(),"UPDATE users SET password_hash=$1,must_change_password=FALSE WHERE id=$2",passwordHash(c.NewPassword),u.ID);e!=nil{fail(w,500,"Password update failed");return}
 if _,e=tx.Exec(r.Context(),"DELETE FROM sessions WHERE user_id=$1",u.ID);e!=nil{fail(w,500,"Session revocation failed");return}
 if tx.Commit(r.Context())!=nil{fail(w,500,"Password update failed");return}
 http.SetCookie(w,cookie("",s.secure,-1));respond(w,200,map[string]any{"ok":true,"reauthenticate":true})
}
func (s *Server) logout(w http.ResponseWriter,r *http.Request) {
 if c,e:=r.Cookie(cookieName);e==nil {_ ,_=s.db.Exec(r.Context(),"DELETE FROM sessions WHERE token_hash=$1",tokenHash(c.Value))}
 http.SetCookie(w,cookie("",s.secure,-1));respond(w,200,map[string]any{"ok":true})
}
func (s *Server) users(w http.ResponseWriter,r *http.Request) {
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return};if u.MustChange{fail(w,403,"Password change required");return}
 if r.Method=="GET" {
 rows,e:=s.db.Query(r.Context(),"SELECT id,name,email,username,role,must_change_password,mfa_enabled FROM users WHERE active=TRUE ORDER BY name LIMIT 500")
 if e!=nil{fail(w,500,"Directory unavailable");return};defer rows.Close()
 list:=[]any{}
 for rows.Next(){var x User;if rows.Scan(&x.ID,&x.Name,&x.Email,&x.Username,&x.Role,&x.MustChange,&x.MFAEnabled)==nil{list=append(list,x.data())}}
 respond(w,200,map[string]any{"users":list});return
 }
 if u.Role!="Admin"{fail(w,403,"Administrator required");return}
 var c struct {Name,Email,Username,Password string}
 if asJSON(r,&c)!=nil||len(strings.TrimSpace(c.Name))<2||len(c.Name)>120||len(c.Email)>254||!strings.Contains(c.Email,"@")||len(c.Password)<8||len(c.Password)>1024 {fail(w,400,"Valid name, email and password (8+ characters) required");return}
 var id int64
 c.Username=strings.ToLower(strings.TrimSpace(c.Username))
 if c.Username=="" {c.Username=generatedUsername(c.Email)}
 if !validUsername(c.Username){fail(w,400,"Username must be 3–32 letters, numbers, underscores or hyphens");return}
 e=s.db.QueryRow(r.Context(),"INSERT INTO users(name,email,username,password_hash,role) VALUES($1,lower($2),$3,$4,'Regular') RETURNING id",strings.TrimSpace(c.Name),strings.TrimSpace(c.Email),c.Username,passwordHash(c.Password)).Scan(&id)
 if e!=nil{fail(w,409,"Unable to create user or email already in use");return}
 s.audit(r,u.ID,"user.created",c.Username)
 respond(w,201,map[string]any{"user":(User{ID:id,Name:strings.TrimSpace(c.Name),Email:strings.ToLower(strings.TrimSpace(c.Email)),Username:c.Username,Role:"Regular"}).data()})
}
// acceptedBrowserOrigin handles Cloudflare Tunnel forwarding the appliance IP
// as HTTP Host while the browser's Origin is its public HTTPS hostname.
// Browsers set Sec-Fetch-Site automatically; untrusted cross-site browser
// requests are additionally rejected in the API's fetch-metadata check.
func acceptedBrowserOrigin(r *http.Request, secure bool) bool {
 origin:=r.Header.Get("Origin")
 if origin=="" {return true}
 u,e:=url.Parse(origin)
 if e!=nil||u.Host==""||u.User!=nil||u.Path!=""||u.RawQuery!=""||u.Fragment!="" {return false}
 if u.Scheme!="https" && (secure||u.Scheme!="http") {return false}
 if strings.EqualFold(u.Host,r.Host) {return true}
 if secure&&u.Scheme=="https" {
  for _,name:=range []string{os.Getenv("NOVANEXUS_TUNNEL_DOMAIN"),os.Getenv("NOVANEXUS_PUBLIC_DOMAIN")} {
   name=strings.TrimSpace(strings.TrimPrefix(name,"https://"))
   name=strings.TrimSuffix(name,"/")
   if name!=""&&strings.EqualFold(u.Host,name){return true}
  }
  // Cloudflare's HTTP Host Header override changes the upstream Host only.
  // The browser's same-origin fetch metadata still reliably identifies a
  // same-origin request; never permit missing, "none" or "same-site" here.
  if r.Header.Get("Sec-Fetch-Site")=="same-origin" {return true}
 }
 return false
}

// Only the authenticated attachment upload route accepts multipart bodies.
func validAPIContentType(method,path,header string) bool {
 if method=="PUT"&&path=="/api/messages/uploads/chunk"{kind,_,err:=mime.ParseMediaType(header);return err==nil&&kind=="application/octet-stream"}
 if method=="POST"&&(path=="/api/messages/attachment"||path=="/api/collaboration/groups/attachment"){
  kind,params,err:=mime.ParseMediaType(header)
  return err==nil&&kind=="multipart/form-data"&&params["boundary"]!=""
 }
 return strings.Split(header,";")[0]=="application/json"
}

func (s *Server) api(w http.ResponseWriter,r *http.Request) {
 w.Header().Set("X-Content-Type-Options","nosniff")
 if r.Method!="GET"&&r.Method!="HEAD" {
  if !validAPIContentType(r.Method,r.URL.Path,r.Header.Get("Content-Type")){fail(w,415,"Unsupported request content type");return}
  if !acceptedBrowserOrigin(r,s.secure){fail(w,403,"Origin rejected");return}
  if site:=r.Header.Get("Sec-Fetch-Site");site!=""&&site!="same-origin"&&site!="none"{fail(w,403,"Cross-site request rejected");return}
 }
 switch r.URL.Path {
 case "/api/admin/reset-password":s.adminResetPasswordAPI(w,r)
 case "/api/admin/directory":s.adminDirectoryAPI(w,r)
 case "/api/admin/users":s.adminUsersAPI(w,r)
 case "/api/admin/settings":s.adminSettingsAPI(w,r)
 case "/api/admin/logs":s.adminLogsAPI(w,r)
 case "/api/admin/storage/health":s.adminStorageHealthAPI(w,r)
 case "/api/admin/groups":s.adminGroupsAPI(w,r)
 case "/api/collaboration/groups":s.groupChatsAPI(w,r)
 case "/api/collaboration/groups/messages":s.groupChatMessagesAPI(w,r)
 case "/api/collaboration/groups/search":s.groupMessageSearchAPI(w,r)
 case "/api/collaboration/groups/apps":s.groupWorkspaceAppsAPI(w,r)
 case "/api/collaboration/groups/attachment":s.groupAttachmentAPI(w,r)
 case "/api/collaboration/groups/unread":s.groupUnreadAPI(w,r)
 case "/api/workspace/settings":s.workspaceSettingsAPI(w,r)
 case "/api/workspace/apps":s.workspaceAppsAPI(w,r)
 case "/api/admin/workspace/apps":s.adminWorkspaceAppsAPI(w,r)
 case "/api/assistant/chat":s.aiAssistantAPI(w,r)
 case "/api/branding":publicBrandingAPI(s,w,r)
 case "/api/terms":s.termsAPI(w,r)
 case "/api/admin/branding":s.adminBrandingAPI(w,r)
 case "/api/dashboard/health":s.dashboardHealthAPI(w,r)
 case "/api/health":if e:=s.db.Ping(r.Context());e!=nil{fail(w,503,"Database unavailable")}else{respond(w,200,map[string]any{"status":"ok"})}
 case "/api/meetings/create":s.createMeetingAPI(w,r)
 case "/api/meetings/personal":s.personalMeetingAPI(w,r)
 case "/api/meetings/breakouts":s.breakoutAPI(w,r)
 case "/api/calls":s.callsAPI(w,r)
 case "/api/presence":s.presenceAPI(w,r)
 case "/api/meetings/token":s.meetingTokenAPI(w,r)
 case "/api/meetings/moderation":s.meetingModerationAPI(w,r)
 case "/api/meetings/avatars":s.meetingAvatarsAPI(w,r)
 case "/api/meetings/guest-token":s.guestMeetingTokenAPI(w,r)
 case "/api/meetings/guest-info":s.guestMeetingInfoAPI(w,r)
 case "/api/meetings/password":s.meetingPasswordAPI(w,r)
 case "/api/meetings/waiting":s.meetingWaitingAPI(w,r)
 case "/api/meetings/waiting/cancel":s.cancelMeetingWaitingAPI(w,r)
 case "/api/messages/reactions":s.messageReactionsAPI(w,r)
 case "/api/messages/recent":s.recentMessagesAPI(w,r)
 case "/api/messages/unread":s.unreadMessagesAPI(w,r)
 case "/api/messages":s.messagesAPI(w,r)
 case "/api/messages/giphy/config":s.giphyConfigAPI(w,r)
 case "/api/messages/uploads/download":s.resumableDownloadAPI(w,r)
 case "/api/messages/uploads/chunk":s.resumableChunkAPI(w,r)
 case "/api/messages/uploads":s.resumableUploadAPI(w,r)
 case "/api/messages/attachment":s.messageAttachmentAPI(w,r)
 case "/api/calendar":s.calendarAPI(w,r)
 case "/api/integrations/mail/settings":s.mailIntegrationSettings(w,r)
 case "/api/integrations/mail/create":s.mailIntegrationCreate(w,r)
 case "/api/calendar/rsvp":s.calendarRSVPAPI(w,r)
 case "/api/admin/security/saml":s.samlConfigurationAPI(w,r)
 case "/api/auth/saml/status":s.samlStatusAPI(w,r)
 case "/api/auth/saml/start":s.samlStartAPI(w,r)
 case "/api/auth/mfa":s.mfaAPI(w,r)
 case "/api/auth/login":if r.Method=="POST"{s.login(w,r)}else{fail(w,405,"Method not allowed")}
 case "/api/auth/me":if r.Method=="GET"{s.me(w,r)}else{fail(w,405,"Method not allowed")}
 case "/api/account/profile":s.profileAPI(w,r)
 case "/api/auth/logout":if r.Method=="POST"{s.logout(w,r)}else{fail(w,405,"Method not allowed")}
 case "/api/auth/change-password":if r.Method=="POST"{s.changePassword(w,r)}else{fail(w,405,"Method not allowed")}
 case "/api/users":if r.Method=="GET"||r.Method=="POST"{s.users(w,r)}else{fail(w,405,"Method not allowed")}
 default:fail(w,404,"API endpoint not available")
 }
}
func migrate(ctx context.Context,db *pgxpool.Pool) error {
 statements:=[]string{
  "CREATE TABLE IF NOT EXISTS users (id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL,email TEXT NOT NULL UNIQUE,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('Admin','Regular')),active BOOLEAN NOT NULL DEFAULT TRUE,must_change_password BOOLEAN NOT NULL DEFAULT FALSE)",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password BOOLEAN NOT NULL DEFAULT FALSE",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT",
  "UPDATE users SET username = CASE WHEN email='admin@local.invalid' THEN 'admin' ELSE 'user'||id::text END WHERE username IS NULL",
  "CREATE UNIQUE INDEX IF NOT EXISTS users_username_ci_unique ON users(lower(username))",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS job_title TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS birthday TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_version TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_secret TEXT",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_pending_secret TEXT",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS mfa_last_step BIGINT NOT NULL DEFAULT 0",
  "CREATE TABLE IF NOT EXISTS mfa_recovery_codes(user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,code_hash TEXT NOT NULL,PRIMARY KEY(user_id,code_hash))",
  "CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY,user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TIMESTAMPTZ NOT NULL)",
  "CREATE TABLE IF NOT EXISTS user_presence (user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,mode TEXT NOT NULL DEFAULT 'available' CHECK(mode IN ('available','busy','away','offline')),idle BOOLEAN NOT NULL DEFAULT TRUE,last_seen TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "CREATE TABLE IF NOT EXISTS app_settings (name TEXT PRIMARY KEY,value TEXT NOT NULL)",
  "INSERT INTO app_settings(name,value) VALUES ('workspace_name','NovaNexus Workspace'),('default_meeting_limit','1000'),('session_minutes','480'),('waiting_room_enabled','false'),('waiting_room_message','Please wait for your host to admit you.'),('ai_enabled','true'),('meeting_public_url','') ON CONFLICT(name) DO NOTHING",
  "CREATE TABLE IF NOT EXISTS workspace_external_apps (id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL UNIQUE,description TEXT NOT NULL,publisher TEXT NOT NULL,url TEXT NOT NULL,enabled BOOLEAN NOT NULL DEFAULT FALSE)",
  "CREATE TABLE IF NOT EXISTS workspace_app_selections (user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,app_key TEXT NOT NULL CHECK(length(app_key) BETWEEN 1 AND 80),pinned BOOLEAN NOT NULL DEFAULT FALSE,PRIMARY KEY(user_id,app_key))",
  "CREATE INDEX IF NOT EXISTS workspace_app_selection_key_idx ON workspace_app_selections(app_key)",
  "CREATE TABLE IF NOT EXISTS audit_events (id BIGSERIAL PRIMARY KEY,actor_id BIGINT REFERENCES users(id) ON DELETE SET NULL,event TEXT NOT NULL,target TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "CREATE TABLE IF NOT EXISTS workspace_groups (id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL UNIQUE,description TEXT NOT NULL DEFAULT '')",
  "CREATE TABLE IF NOT EXISTS group_members (group_id BIGINT NOT NULL REFERENCES workspace_groups(id) ON DELETE CASCADE,user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(group_id,user_id))",
  "CREATE TABLE IF NOT EXISTS collaboration_groups (id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',owner_id BIGINT NOT NULL REFERENCES users(id),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "CREATE TABLE IF NOT EXISTS collaboration_group_members (group_id BIGINT NOT NULL REFERENCES collaboration_groups(id) ON DELETE CASCADE,user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(group_id,user_id))",
  "CREATE TABLE IF NOT EXISTS collaboration_group_apps (group_id BIGINT NOT NULL REFERENCES collaboration_groups(id) ON DELETE CASCADE,app_id BIGINT NOT NULL REFERENCES workspace_external_apps(id) ON DELETE CASCADE,PRIMARY KEY(group_id,app_id))",
  "CREATE INDEX IF NOT EXISTS collaboration_group_apps_app_idx ON collaboration_group_apps(app_id)",
  "ALTER TABLE collaboration_group_members ADD COLUMN IF NOT EXISTS last_read_id BIGINT NOT NULL DEFAULT 0 CHECK(last_read_id>=0)",
  "CREATE INDEX IF NOT EXISTS collaboration_members_user_idx ON collaboration_group_members(user_id,group_id)",
  "CREATE TABLE IF NOT EXISTS collaboration_group_messages (id BIGSERIAL PRIMARY KEY,group_id BIGINT NOT NULL REFERENCES collaboration_groups(id) ON DELETE CASCADE,sender_id BIGINT NOT NULL REFERENCES users(id),body TEXT NOT NULL CHECK(octet_length(body) BETWEEN 1 AND 4000),client_nonce TEXT NOT NULL CHECK(length(client_nonce) BETWEEN 16 AND 64),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),UNIQUE(group_id,sender_id,client_nonce))",
  "CREATE INDEX IF NOT EXISTS collaboration_group_messages_history_idx ON collaboration_group_messages(group_id,id DESC)",
  "ALTER TABLE collaboration_group_messages ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal','important','urgent'))",
  "ALTER TABLE collaboration_group_messages ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0 CHECK(revision>=0)",
  "ALTER TABLE collaboration_group_messages ADD COLUMN IF NOT EXISTS original_body_hash BYTEA",
  "ALTER TABLE collaboration_group_messages ADD COLUMN IF NOT EXISTS original_priority TEXT",
  "ALTER TABLE collaboration_group_messages ADD COLUMN IF NOT EXISTS edit_sequence BIGINT NOT NULL DEFAULT 0 CHECK(edit_sequence>=0)",
  "CREATE SEQUENCE IF NOT EXISTS collaboration_group_edit_sequence",
  "CREATE INDEX IF NOT EXISTS collaboration_group_edit_cursor_idx ON collaboration_group_messages(group_id,edit_sequence) WHERE edit_sequence>0",
  "CREATE TABLE IF NOT EXISTS collaboration_group_attachments (message_id BIGINT PRIMARY KEY REFERENCES collaboration_group_messages(id) ON DELETE CASCADE,filename TEXT NOT NULL,content_type TEXT NOT NULL,content BYTEA NOT NULL,size_bytes INT NOT NULL CHECK(size_bytes BETWEEN 1 AND 10485760 AND size_bytes=octet_length(content)))",
  "CREATE TABLE IF NOT EXISTS direct_messages (id BIGSERIAL PRIMARY KEY,sender_id BIGINT NOT NULL REFERENCES users(id),recipient_id BIGINT NOT NULL REFERENCES users(id),body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 4000),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'normal' CHECK(priority IN ('normal','important','urgent'))",
  "ALTER TABLE direct_messages ADD COLUMN IF NOT EXISTS revision INTEGER NOT NULL DEFAULT 0 CHECK(revision >= 0)",
  "CREATE TABLE IF NOT EXISTS message_read_cursors (user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,peer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,last_read_id BIGINT NOT NULL CHECK(last_read_id>0),PRIMARY KEY(user_id,peer_id))",
  "CREATE INDEX IF NOT EXISTS direct_messages_recipient_sender_idx ON direct_messages(recipient_id,sender_id,id)",
  "CREATE TABLE IF NOT EXISTS message_attachments (message_id BIGINT PRIMARY KEY REFERENCES direct_messages(id) ON DELETE CASCADE,filename TEXT NOT NULL,content_type TEXT NOT NULL,content BYTEA NOT NULL,size_bytes INT NOT NULL)",
  "CREATE TABLE IF NOT EXISTS message_reactions (message_id BIGINT NOT NULL REFERENCES direct_messages(id) ON DELETE CASCADE,user_id BIGINT NOT NULL REFERENCES users(id),emoji TEXT NOT NULL,PRIMARY KEY(message_id,user_id,emoji))",
  "CREATE TABLE IF NOT EXISTS attachment_uploads (id UUID PRIMARY KEY,owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,recipient_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,filename TEXT NOT NULL,total_bytes BIGINT NOT NULL CHECK(total_bytes BETWEEN 1 AND 45000000000),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL,completed_message_id BIGINT UNIQUE REFERENCES direct_messages(id) ON DELETE CASCADE,CHECK(owner_id<>recipient_id))",
  "CREATE TABLE IF NOT EXISTS attachment_upload_chunks (upload_id UUID NOT NULL REFERENCES attachment_uploads(id) ON DELETE CASCADE,chunk_index INT NOT NULL CHECK(chunk_index>=0 AND chunk_index<5365),content BYTEA NOT NULL CHECK(octet_length(content) BETWEEN 1 AND 8388608),sha256 BYTEA NOT NULL CHECK(octet_length(sha256)=32),PRIMARY KEY(upload_id,chunk_index))",
  "CREATE INDEX IF NOT EXISTS attachment_uploads_pending_owner_idx ON attachment_uploads(owner_id,expires_at) WHERE completed_message_id IS NULL",
  "CREATE INDEX IF NOT EXISTS attachment_uploads_pending_expiry_idx ON attachment_uploads(expires_at) WHERE completed_message_id IS NULL",
  "CREATE INDEX IF NOT EXISTS direct_messages_pair_idx ON direct_messages(sender_id,recipient_id,id DESC)",
  "CREATE TABLE IF NOT EXISTS meeting_rooms (room VARCHAR(8) PRIMARY KEY CHECK(room ~ '^[0-9]{8}$'),owner_id BIGINT NOT NULL REFERENCES users(id),kind TEXT NOT NULL DEFAULT 'normal' CHECK(kind IN ('normal','call')),closed BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())",
  "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS guest_password_hash TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS personal BOOLEAN NOT NULL DEFAULT FALSE",
  "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS personal_password_ciphertext TEXT NOT NULL DEFAULT ''",
  "CREATE UNIQUE INDEX IF NOT EXISTS meeting_personal_owner_unique ON meeting_rooms(owner_id) WHERE personal",
  "CREATE TABLE IF NOT EXISTS meeting_waiting_requests (id TEXT PRIMARY KEY,room VARCHAR(8) NOT NULL REFERENCES meeting_rooms(room) ON DELETE CASCADE,secret_hash TEXT NOT NULL UNIQUE,user_id BIGINT REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,password_version TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','admitted','denied','cancelled')),created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL)",
  "CREATE INDEX IF NOT EXISTS meeting_waiting_room_idx ON meeting_waiting_requests(room,state,expires_at)",
  "CREATE TABLE IF NOT EXISTS group_meeting_policies (group_id BIGINT PRIMARY KEY REFERENCES workspace_groups(id) ON DELETE CASCADE,duration_minutes INT CHECK(duration_minutes BETWEEN 0 AND 10080),participant_cap INT CHECK(participant_cap BETWEEN 0 AND 1000),expires_at TIMESTAMPTZ)",
  "CREATE TABLE IF NOT EXISTS user_meeting_policies (user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,duration_minutes INT CHECK(duration_minutes BETWEEN 0 AND 10080),participant_cap INT CHECK(participant_cap BETWEEN 0 AND 1000),expires_at TIMESTAMPTZ)",
  "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS policy_started_at TIMESTAMPTZ",
  "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS policy_deadline TIMESTAMPTZ",
  "ALTER TABLE meeting_rooms ADD COLUMN IF NOT EXISTS policy_participant_cap INT CHECK(policy_participant_cap BETWEEN 0 AND 1000)",
  "CREATE TABLE IF NOT EXISTS direct_calls (id BIGSERIAL PRIMARY KEY,caller_id BIGINT NOT NULL REFERENCES users(id),recipient_id BIGINT NOT NULL REFERENCES users(id),room VARCHAR(8) NOT NULL UNIQUE REFERENCES meeting_rooms(room),status TEXT NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','accepted','declined','missed','canceled','ended')),audio_only BOOLEAN NOT NULL DEFAULT FALSE,created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),expires_at TIMESTAMPTZ NOT NULL)",
  "ALTER TABLE direct_calls ADD COLUMN IF NOT EXISTS answered_at TIMESTAMPTZ",
  "ALTER TABLE direct_calls ADD COLUMN IF NOT EXISTS ended_at TIMESTAMPTZ",
  "ALTER TABLE direct_calls DROP CONSTRAINT IF EXISTS direct_calls_status_check",
  "ALTER TABLE direct_calls ADD CONSTRAINT direct_calls_status_check CHECK(status IN ('ringing','accepted','declined','missed','canceled','ended'))",
  "CREATE INDEX IF NOT EXISTS direct_calls_user_status_idx ON direct_calls(recipient_id,status,created_at DESC)",
  "CREATE TABLE IF NOT EXISTS meeting_breakouts (id BIGSERIAL PRIMARY KEY,parent VARCHAR(8) NOT NULL REFERENCES meeting_rooms(room) ON DELETE CASCADE,name VARCHAR(80) NOT NULL)",
  "CREATE TABLE IF NOT EXISTS breakout_members (breakout_id BIGINT NOT NULL REFERENCES meeting_breakouts(id) ON DELETE CASCADE,user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,PRIMARY KEY(breakout_id,user_id))",
  "CREATE TABLE IF NOT EXISTS calendar_events (id BIGSERIAL PRIMARY KEY,owner_id BIGINT NOT NULL REFERENCES users(id),title TEXT NOT NULL,event_date DATE NOT NULL,event_time TIME NOT NULL,duration_minutes INT NOT NULL DEFAULT 60)",
  "ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS meeting_room VARCHAR(8) REFERENCES meeting_rooms(room) ON DELETE SET NULL",
  "ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS attendees TEXT[] NOT NULL DEFAULT '{}'::text[]",
  "ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS event_type TEXT NOT NULL DEFAULT 'work'",
  "CREATE TABLE IF NOT EXISTS calendar_rsvps (event_id BIGINT NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,attendee_email TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('accepted','declined','tentative')),updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),PRIMARY KEY(event_id,attendee_email))",
  "CREATE INDEX IF NOT EXISTS calendar_events_owner_date_idx ON calendar_events(owner_id,event_date,event_time)",
  "CREATE TABLE IF NOT EXISTS mail_integration_tokens(owner_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT UNIQUE NOT NULL,expires_at TIMESTAMPTZ NOT NULL)",
  "CREATE TABLE IF NOT EXISTS mail_integration_requests(owner_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,request_id TEXT NOT NULL,event_id BIGINT NOT NULL,room TEXT NOT NULL,request_hash TEXT NOT NULL,created_at TIMESTAMPTZ NOT NULL DEFAULT now(),PRIMARY KEY(owner_id,request_id))",
  "ALTER TABLE mail_integration_requests ADD COLUMN IF NOT EXISTS request_hash TEXT NOT NULL DEFAULT ''",
  "CREATE INDEX IF NOT EXISTS mail_integration_requests_owner_created_idx ON mail_integration_requests(owner_id,created_at)",
  "ALTER TABLE users ADD COLUMN IF NOT EXISTS mail_credential_epoch BIGINT NOT NULL DEFAULT 0",
  "ALTER TABLE mail_integration_tokens ADD COLUMN IF NOT EXISTS credential_epoch BIGINT NOT NULL DEFAULT -1",
  `CREATE OR REPLACE FUNCTION nexus_mail_credential_epoch() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN
   IF ROW(NEW.password_hash,NEW.mfa_enabled,NEW.mfa_secret,NEW.email,NEW.active,NEW.must_change_password,NEW.terms_version)
      IS DISTINCT FROM ROW(OLD.password_hash,OLD.mfa_enabled,OLD.mfa_secret,OLD.email,OLD.active,OLD.must_change_password,OLD.terms_version) THEN
    NEW.mail_credential_epoch:=OLD.mail_credential_epoch+1;
   END IF;
   RETURN NEW;
  END;
  $$`,
  "CREATE OR REPLACE TRIGGER nexus_mail_credential_epoch BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION nexus_mail_credential_epoch()",
 }
 for _,query:=range statements {if _,e:=db.Exec(ctx,query);e!=nil{return e}}
 return migrateRoleGroups(ctx,db)
}
func main() {
 ctx,cancel:=context.WithTimeout(context.Background(),30*time.Second);defer cancel()
 db,err:=pgxpool.New(ctx,os.Getenv("DATABASE_URL"));if err!=nil{log.Fatal(err)}
 if err=db.Ping(ctx);err!=nil{log.Fatal(err)}
 if err=migrate(ctx,db);err!=nil{log.Fatal(err)}
 adminPassword:=os.Getenv("BOOTSTRAP_ADMIN_PASSWORD")
 if len(adminPassword)<24 {log.Fatal("BOOTSTRAP_ADMIN_PASSWORD must be a unique randomly generated password of at least 24 characters")}
 s:=&Server{db:db,secure:os.Getenv("NODE_ENV")=="production",attempts:make(map[string][]time.Time)}
 var count int
 if e:=db.QueryRow(ctx,"SELECT count(*) FROM users WHERE role='Admin'").Scan(&count);e!=nil{log.Fatal(e)}
 if count==0 {
  _,err=db.Exec(ctx,"INSERT INTO users(name,email,username,password_hash,role,must_change_password) VALUES('Administrator','admin@local.invalid','admin',$1,'Admin',TRUE)",passwordHash(adminPassword))
  if err!=nil{log.Fatal(err)}
 } else {
  // Upgrade a pending legacy admin/admin + setup-code installation without exposing a default password.
  // Once the password is changed, must_change_password is FALSE and this migration no longer applies.
  var adminID int64
  var stored string
  e:=db.QueryRow(ctx,"SELECT id,password_hash FROM users WHERE email='admin@local.invalid' AND role='Admin' AND must_change_password=TRUE AND active=TRUE").Scan(&adminID,&stored)
  if e==nil && !verifyPassword(adminPassword,stored) {
   tx,te:=db.Begin(ctx);if te!=nil{log.Fatal(te)}
   if _,te=tx.Exec(ctx,"UPDATE users SET password_hash=$1 WHERE id=$2 AND must_change_password=TRUE",passwordHash(adminPassword),adminID);te!=nil{_ =tx.Rollback(ctx);log.Fatal(te)}
   if _,te=tx.Exec(ctx,"DELETE FROM sessions WHERE user_id=$1",adminID);te!=nil{_ =tx.Rollback(ctx);log.Fatal(te)}
   if te=tx.Commit(ctx);te!=nil{log.Fatal(te)}
   log.Println("Legacy pending administrator credentials upgraded to the installation password")
  } else if e!=nil && !errors.Is(e,pgx.ErrNoRows) {log.Fatal(e)}
 }
 mux:=http.NewServeMux();mux.HandleFunc("/api/",s.api)
 dist:="dist"
 mux.HandleFunc("/",func(w http.ResponseWriter,r *http.Request){
  if r.URL.Path=="/" {w.Header().Set("Cache-Control","no-store");http.ServeFile(w,r,filepath.Join(dist,"index.html"));return}
  p:=filepath.Clean(strings.TrimPrefix(r.URL.Path,"/"))
  full:=filepath.Join(dist,p);if !strings.HasPrefix(full,dist+string(os.PathSeparator)){http.NotFound(w,r);return}
  if st,e:=os.Stat(full);e==nil&&!st.IsDir(){
   // Serve logo SVG files as an image with no HTML fallback or stale caching.
   if p=="nexus-workspace-logo.svg" || p=="nexus-workspace-icon.svg" {
    w.Header().Set("Content-Type","image/svg+xml")
    w.Header().Set("Cache-Control","no-store")
    http.ServeFile(w,r,full);return
   }
   // Vite assets are content-hashed. A missing script must not silently
   // receive index.html with the wrong MIME type through a tunnel/cache.
   if strings.HasPrefix(r.URL.Path,"/assets/"){w.Header().Set("Cache-Control","public, max-age=31536000, immutable")}
   http.ServeFile(w,r,full);return
  }
  if strings.HasSuffix(p,".svg") || strings.HasPrefix(r.URL.Path,"/assets/")||strings.HasPrefix(r.URL.Path,"/src/")||strings.HasSuffix(p,".js")||strings.HasSuffix(p,".css")||strings.HasSuffix(p,".map"){
   w.Header().Set("Cache-Control","no-store")
   http.NotFound(w,r);return
  }
  w.Header().Set("Cache-Control","no-store");http.ServeFile(w,r,filepath.Join(dist,"index.html"))
 })
 handler:=http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
  if s.guestLimited(w,r){return}
  w.Header().Set("X-Content-Type-Options","nosniff")
  w.Header().Set("X-Frame-Options","DENY")
  w.Header().Set("Referrer-Policy","no-referrer")
  mux.ServeHTTP(w,r)
 })
 srv:=&http.Server{Addr:":"+fallback(os.Getenv("PORT"),"3000"),Handler:handler,ReadHeaderTimeout:5*time.Second,ReadTimeout:15*time.Second,WriteTimeout:30*time.Second,IdleTimeout:60*time.Second}
 log.Println("NovaNexus Go API starting");log.Fatal(srv.ListenAndServe())
}
func fallback(v,otherwise string) string {if v==""{return otherwise};return v}


