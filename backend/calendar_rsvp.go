package main

import (
 "net/http"
 "strings"
 "strconv"
 "encoding/json"
 "github.com/jackc/pgx/v5"
)

func validCalendarRSVP(status string) bool {
 switch status {case "accepted","declined","tentative": return true};return false
}

// Only authenticated invitees may respond. Organizer may read the full roster;
// invitees see their own response and event details, never other invitees.
func (s *Server) calendarRSVPAPI(w http.ResponseWriter,r *http.Request){
 u,err:=s.who(r)
 if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 w.Header().Set("Cache-Control","no-store")
 ctx:=r.Context()
 email:=strings.ToLower(strings.TrimSpace(u.Email))
 if email==""{fail(w,403,"Email address required");return}
 if r.Method=="GET"&&r.URL.Query().Get("id")==""{
  rows,err:=s.db.Query(ctx,`SELECT e.id,e.title,e.event_date::text,e.event_time::text,e.duration_minutes,COALESCE(e.meeting_room,''),COALESCE(v.status,'pending') FROM calendar_events e LEFT JOIN calendar_rsvps v ON v.event_id=e.id AND v.attendee_email=$1 WHERE e.owner_id<>$2 AND EXISTS(SELECT 1 FROM unnest(e.attendees) a(email) WHERE lower(a.email)=$1) ORDER BY e.event_date,e.event_time LIMIT 1000`,email,u.ID)
  if err!=nil{fail(w,500,"Invitations unavailable");return};defer rows.Close()
  items:=make([]map[string]any,0)
  for rows.Next(){var id int64;var title,date,clock,room,status string;var duration int
   if rows.Scan(&id,&title,&date,&clock,&duration,&room,&status)!=nil{fail(w,500,"Invitations unavailable");return}
   items=append(items,map[string]any{"id":id,"title":title,"date":date,"time":clock,"duration":duration,"link":calendarRoomPath(room),"status":status})
  }
  if rows.Err()!=nil{fail(w,500,"Invitations unavailable");return}
  respond(w,200,map[string]any{"invitations":items});return
 }
 id,err:=strconv.ParseInt(r.URL.Query().Get("id"),10,64)
 if err!=nil||id<=0{fail(w,400,"Invalid event ID");return}
 if r.Method=="GET"{
  rows,err:=s.db.Query(ctx,`SELECT a.email,COALESCE(v.status,'pending') FROM calendar_events e CROSS JOIN LATERAL unnest(e.attendees) a(email) LEFT JOIN calendar_rsvps v ON v.event_id=e.id AND v.attendee_email=lower(a.email) WHERE e.id=$1 AND e.owner_id=$2 ORDER BY a.email`,id,u.ID)
  if err!=nil{fail(w,500,"Responses unavailable");return};defer rows.Close()
  items:=make([]map[string]string,0)
  for rows.Next(){var address,status string;if rows.Scan(&address,&status)!=nil{fail(w,500,"Responses unavailable");return};items=append(items,map[string]string{"email":address,"status":status})}
  if rows.Err()!=nil{fail(w,500,"Responses unavailable");return}
  respond(w,200,map[string]any{"responses":items});return
 }
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 var req struct{Status string}
 if json.NewDecoder(http.MaxBytesReader(w,r.Body,1024)).Decode(&req)!=nil||!validCalendarRSVP(req.Status){fail(w,400,"Invalid RSVP status");return}
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Responses unavailable");return};defer tx.Rollback(ctx)
 var owner int64;var attendees []string
 err=tx.QueryRow(ctx,"SELECT owner_id,attendees FROM calendar_events WHERE id=$1 FOR UPDATE",id).Scan(&owner,&attendees)
 if err==pgx.ErrNoRows{fail(w,404,"Invitation not found");return}
 if err!=nil{fail(w,500,"Responses unavailable");return}
 invited:=false
 for _,address:=range attendees{if strings.EqualFold(address,email){invited=true;break}}
 if !invited||owner==u.ID{fail(w,404,"Invitation not found");return}
 _,err=tx.Exec(ctx,"INSERT INTO calendar_rsvps(event_id,attendee_email,status) VALUES($1,$2,$3) ON CONFLICT(event_id,attendee_email) DO UPDATE SET status=EXCLUDED.status,updated_at=NOW()",id,email,req.Status)
 if err!=nil{fail(w,500,"Unable to save response");return}
 if tx.Commit(ctx)!=nil{fail(w,500,"Unable to save response");return}
 respond(w,200,map[string]any{"status":req.Status})
}
