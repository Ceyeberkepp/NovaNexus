package main

import (
 "net/http"
)

func (s *Server) unreadMessagesAPI(w http.ResponseWriter,r *http.Request){
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 if r.Method=="GET"{
  rows,e:=s.db.Query(r.Context(),`SELECT d.sender_id,COUNT(*),MAX(d.id) FROM direct_messages d
   LEFT JOIN message_read_cursors c ON c.user_id=d.recipient_id AND c.peer_id=d.sender_id
   WHERE d.recipient_id=$1 AND d.id>COALESCE(c.last_read_id,0)
   GROUP BY d.sender_id ORDER BY MAX(d.id) DESC`,u.ID)
  if e!=nil{fail(w,500,"Unread messages unavailable");return};defer rows.Close()
  peers:=make([]map[string]any,0);var total int64
  for rows.Next(){var peer,count,last int64;if rows.Scan(&peer,&count,&last)!=nil{fail(w,500,"Unread messages unavailable");return};total+=count;peers=append(peers,map[string]any{"peer":peer,"count":count,"last":last})}
  if rows.Err()!=nil{fail(w,500,"Unread messages unavailable");return}
  respond(w,200,map[string]any{"total":total,"peers":peers});return
 }
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 var c struct{Peer,Through int64}
 if asJSON(r,&c)!=nil||c.Peer<=0||c.Peer==u.ID||c.Through<=0{fail(w,400,"Invalid read cursor");return}
 // Only acknowledge an actual inbound message addressed to this user.
 result,e:=s.db.Exec(r.Context(),`INSERT INTO message_read_cursors(user_id,peer_id,last_read_id)
  SELECT recipient_id,sender_id,id FROM direct_messages WHERE recipient_id=$1 AND sender_id=$2 AND id=$3
  ON CONFLICT(user_id,peer_id) DO UPDATE SET last_read_id=GREATEST(message_read_cursors.last_read_id,EXCLUDED.last_read_id)`,u.ID,c.Peer,c.Through)
 if e!=nil{fail(w,500,"Could not mark messages read");return}
 if result.RowsAffected()==0{fail(w,404,"Message not found");return}
 respond(w,200,map[string]any{"ok":true})
}
