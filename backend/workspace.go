package main

import (
 "encoding/json"
 "crypto/rand"
 "fmt"
 "math/big"
 "net/mail"
 "net/http"
 "strconv"
 "strings"
 "time"
 "github.com/jackc/pgx/v5"
)

// Messages are server-persisted direct messages. Group delivery requires a separate
// authorization and membership model and is intentionally not simulated.
func (s *Server) messagesAPI(w http.ResponseWriter, r *http.Request) {
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange {fail(w,403,"Password change required");return}
 peer,e:=strconv.ParseInt(r.URL.Query().Get("peer"),10,64)
 if e!=nil||peer<=0||peer==u.ID {fail(w,400,"Select another user");return}
 var exists bool
 if e=s.db.QueryRow(r.Context(),"SELECT EXISTS(SELECT 1 FROM users WHERE id=$1 AND active=TRUE)",peer).Scan(&exists);e!=nil||!exists {fail(w,404,"User not found");return}
 if r.Method=="GET" {
  rows,e:=s.db.Query(r.Context(),`SELECT recent.id,recent.sender_id,recent.body,recent.created_at,recent.priority,recent.revision,COALESCE(a.filename,upload.filename,''),COALESCE(a.content_type,CASE WHEN upload.id IS NOT NULL THEN 'application/octet-stream' END,''),COALESCE(a.size_bytes::bigint,upload.total_bytes,0),upload.id IS NOT NULL FROM (SELECT id,sender_id,body,created_at,priority,revision FROM direct_messages WHERE (sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1) ORDER BY id DESC LIMIT 200) AS recent LEFT JOIN message_attachments a ON a.message_id=recent.id LEFT JOIN attachment_uploads upload ON upload.completed_message_id=recent.id ORDER BY recent.id ASC`,u.ID,peer)
  if e!=nil{fail(w,500,"Messages unavailable");return}
  defer rows.Close()
  messages:=make([]map[string]any,0)
  for rows.Next(){
   var id,from,size int64;var body,name,kind,priority string;var revision int;var large bool;var when time.Time
   if e=rows.Scan(&id,&from,&body,&when,&priority,&revision,&name,&kind,&size,&large);e!=nil{fail(w,500,"Messages unavailable");return}
   item:=map[string]any{"id":id,"sender":from,"text":body,"created_at":when,"priority":priority,"revision":revision}
   if name!="" {path:="/api/messages/attachment?id=";if large{path="/api/messages/uploads/download?id="};item["attachment"]=map[string]any{"name":name,"type":kind,"size":size,"url":path+strconv.FormatInt(id,10)}}
   messages=append(messages,item)
  }
  if rows.Err()!=nil{fail(w,500,"Messages unavailable");return}
  respond(w,200,map[string]any{"messages":messages});return
 }
 if r.Method!="POST"&&r.Method!="PATCH"{fail(w,405,"Method not allowed");return}
 var c struct{ID int64;Text,Priority string;Revision *int}
 if asJSON(r,&c)!=nil||len(strings.TrimSpace(c.Text))==0||len(c.Text)>4000 {fail(w,400,"Message must be between 1 and 4000 characters");return}
 c.Text=strings.TrimSpace(c.Text)
 if c.Priority==""&&r.Method=="POST"{c.Priority="normal"}
 if c.Priority!="normal"&&c.Priority!="important"&&c.Priority!="urgent"{fail(w,400,"Invalid message priority");return}
 var id int64;var when time.Time;var revision int
 if r.Method=="PATCH"{
  if c.ID<=0||c.Revision==nil||*c.Revision<0||strings.HasPrefix(c.Text,"nexus:giphy:v1:"){fail(w,400,"Invalid message edit");return}
  e=s.db.QueryRow(r.Context(),`UPDATE direct_messages m SET body=$1,priority=$2,revision=revision+1 WHERE m.id=$3 AND m.sender_id=$4 AND m.recipient_id=$5 AND m.revision=$6 AND m.body NOT LIKE 'nexus:giphy:v1:%' AND NOT EXISTS(SELECT 1 FROM message_attachments a WHERE a.message_id=m.id) AND NOT EXISTS(SELECT 1 FROM attachment_uploads a WHERE a.completed_message_id=m.id) RETURNING id,created_at,revision`,c.Text,c.Priority,c.ID,u.ID,peer,*c.Revision).Scan(&id,&when,&revision)
  if e==pgx.ErrNoRows{fail(w,409,"Message cannot be edited or has changed. Refresh and try again.");return}
  if e!=nil{fail(w,500,"Unable to edit message");return}
 }else{
  if e=s.db.QueryRow(r.Context(),"INSERT INTO direct_messages(sender_id,recipient_id,body,priority) VALUES($1,$2,$3,$4) RETURNING id,created_at,revision",u.ID,peer,c.Text,c.Priority).Scan(&id,&when,&revision);e!=nil{fail(w,500,"Unable to send message");return}
 }
 status:=201;if r.Method=="PATCH"{status=200}
 respond(w,status,map[string]any{"message":map[string]any{"id":id,"sender":u.ID,"text":c.Text,"created_at":when,"priority":c.Priority,"revision":revision}})
}

func (s *Server) recentMessagesAPI(w http.ResponseWriter,r *http.Request){
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="GET"{fail(w,405,"Method not allowed");return}
 rows,e:=s.db.Query(r.Context(),`SELECT CASE WHEN sender_id=$1 THEN recipient_id ELSE sender_id END AS peer,MAX(created_at) AS last_activity FROM direct_messages WHERE sender_id=$1 OR recipient_id=$1 GROUP BY 1 ORDER BY last_activity DESC LIMIT 500`,u.ID)
 if e!=nil{fail(w,500,"Recent activity unavailable");return}
 defer rows.Close()
 items:=make([]map[string]any,0)
 for rows.Next(){var peer int64;var last time.Time
  if rows.Scan(&peer,&last)!=nil{fail(w,500,"Recent activity unavailable");return}
  items=append(items,map[string]any{"peer":peer,"last":last})
 }
 if rows.Err()!=nil{fail(w,500,"Recent activity unavailable");return}
 respond(w,200,map[string]any{"recent":items})
}

func (s *Server) calendarAPI(w http.ResponseWriter,r *http.Request){
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 if r.Method=="GET"{
  rows,e:=s.db.Query(r.Context(),"SELECT id,title,event_date::text,event_time::text,duration_minutes,event_type,COALESCE(meeting_room,''),attendees FROM calendar_events WHERE owner_id=$1 ORDER BY event_date,event_time LIMIT 1000",u.ID)
  if e!=nil{fail(w,500,"Calendar unavailable");return}
  defer rows.Close()
  items:=make([]map[string]any,0)
  for rows.Next(){var id int64;var title string;var date,timeText,eventType,room string;var duration int;var attendees []string
   if e=rows.Scan(&id,&title,&date,&timeText,&duration,&eventType,&room,&attendees);e!=nil{fail(w,500,"Calendar unavailable");return}
   items=append(items,map[string]any{"id":id,"title":title,"date":date,"time":timeText,"duration":duration,"attendees":attendees,"link":calendarRoomPath(room),"type":eventType})
  }
  if rows.Err()!=nil{fail(w,500,"Calendar unavailable");return}
  respond(w,200,map[string]any{"events":items});return
 }
 if r.Method=="DELETE"{
  id,err:=strconv.ParseInt(r.URL.Query().Get("id"),10,64)
  if err!=nil||id<=0{fail(w,400,"Invalid event ID");return}
  result,err:=s.db.Exec(r.Context(),"DELETE FROM calendar_events WHERE id=$1 AND owner_id=$2",id,u.ID)
  if err!=nil{fail(w,500,"Unable to delete event");return}
  if result.RowsAffected()!=1{fail(w,404,"Event not found");return}
  respond(w,200,map[string]any{"ok":true});return
 }
 if r.Method!="POST"&&r.Method!="PUT"{fail(w,405,"Method not allowed");return}
 var c struct{Title,Date,Time,Type string;Duration int;CreateMeeting bool;Attendees *[]string}
 if e=json.NewDecoder(http.MaxBytesReader(w,r.Body,16384)).Decode(&c);e!=nil{fail(w,400,"Invalid event");return}
 c.Title=strings.TrimSpace(c.Title)
 var attendees []string
 if c.Attendees!=nil{var valid bool;attendees,valid=normalizeCalendarAttendees(*c.Attendees);if !valid{fail(w,400,"Enter up to 100 valid attendee email addresses");return}}
 if c.Type!=""&&!validCalendarType(c.Type){fail(w,400,"Invalid event type");return}
 if len(c.Title)==0||len(c.Title)>160{fail(w,400,"Title required (160 characters max)");return}
 if _,e=time.Parse("2006-01-02",c.Date);e!=nil{fail(w,400,"Invalid date");return}
 if _,e=time.Parse("15:04",c.Time);e!=nil{fail(w,400,"Invalid time");return}
 if c.Duration==0{c.Duration=60}
 if c.Duration<15||c.Duration>1440{fail(w,400,"Invalid duration");return}
 var id int64
 var room string
 status:=201
 ctx:=r.Context()
 tx,err:=s.db.Begin(ctx)
 if err!=nil{fail(w,503,"Calendar unavailable");return}
 defer tx.Rollback(ctx)
 if r.Method=="PUT"{
  id,e=strconv.ParseInt(r.URL.Query().Get("id"),10,64)
  if e!=nil||id<=0{fail(w,400,"Invalid event ID");return}
  err=tx.QueryRow(ctx,"SELECT COALESCE(meeting_room,'') FROM calendar_events WHERE id=$1 AND owner_id=$2 FOR UPDATE",id,u.ID).Scan(&room)
  if err==pgx.ErrNoRows{fail(w,404,"Event not found");return}
  if err!=nil{fail(w,500,"Unable to update event");return}
  status=200
 }
 if c.CreateMeeting&&room==""{
  for attempt:=0;attempt<16;attempt++{
   n,randomErr:=rand.Int(rand.Reader,big.NewInt(90000000))
   if randomErr!=nil{fail(w,503,"Unable to reserve meeting");return}
   candidate:=fmt.Sprintf("%08d",n.Int64()+10000000)
   err=tx.QueryRow(ctx,"INSERT INTO meeting_rooms(room,owner_id,kind) VALUES($1,$2,'normal') ON CONFLICT DO NOTHING RETURNING room",candidate,u.ID).Scan(&room)
   if err==nil{break}
   if err!=pgx.ErrNoRows{fail(w,503,"Unable to reserve meeting");return}
  }
  if room==""{fail(w,503,"Unable to reserve meeting");return}
 }
 if r.Method=="PUT"{
  err=tx.QueryRow(ctx,"UPDATE calendar_events SET title=$1,event_date=$2,event_time=$3,duration_minutes=$4,event_type=COALESCE(NULLIF($7,''),event_type),meeting_room=NULLIF($8,''),attendees=COALESCE($9::text[],attendees) WHERE id=$5 AND owner_id=$6 RETURNING event_type,attendees",c.Title,c.Date,c.Time,c.Duration,id,u.ID,c.Type,room,attendees).Scan(&c.Type,&attendees)
 }else{
  if c.Type==""{c.Type="work"}
  err=tx.QueryRow(ctx,"INSERT INTO calendar_events(owner_id,title,event_date,event_time,duration_minutes,event_type,meeting_room,attendees) VALUES($1,$2,$3,$4,$5,$6,NULLIF($7,''),COALESCE($8::text[],'{}'::text[])) RETURNING id,attendees",u.ID,c.Title,c.Date,c.Time,c.Duration,c.Type,room,attendees).Scan(&id,&attendees)
 }
 if err!=nil{fail(w,500,"Unable to save event");return}
 if _,err=tx.Exec(ctx,"DELETE FROM calendar_rsvps WHERE event_id=$1 AND NOT EXISTS(SELECT 1 FROM unnest($2::text[]) a(email) WHERE lower(a.email)=attendee_email)",id,attendees);err!=nil{fail(w,500,"Unable to save attendees");return}
 if err=tx.Commit(ctx);err!=nil{fail(w,500,"Unable to save event");return}

 respond(w,status,map[string]any{"event":map[string]any{"id":id,"title":c.Title,"date":c.Date,"time":c.Time,"duration":c.Duration,"attendees":attendees,"link":calendarRoomPath(room),"type":c.Type}})
}

func validCalendarType(kind string) bool {
 switch kind {case "work","personal","external","channel","webinar","townhall","appointment","live":return true};return false
}

func calendarRoomPath(room string) string {if eightDigitRoom.MatchString(room){return "/"+room};return ""}

// Store bare email addresses only; no delivery or admission authorization is implied.
func normalizeCalendarAttendees(input []string)([]string,bool){
 out:=make([]string,0);seen:=map[string]bool{}
 if len(input)>100{return nil,false}
 for _,raw:=range input{
  value:=strings.TrimSpace(raw)
  if value==""||len(value)>254||strings.ContainsAny(value,"\r\n"){return nil,false}
  parsed,err:=mail.ParseAddress(value)
  if err!=nil||parsed.Name!=""||parsed.Address!=value||!strings.Contains(value,"@"){return nil,false}
  key:=strings.ToLower(value)
  if !seen[key]{seen[key]=true;out=append(out,value)}
 }
 return out,true
}
