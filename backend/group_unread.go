package main

import (
 "errors"
 "net/http"

 "github.com/jackc/pgx/v5"
)

// Collaboration read cursors belong to current membership rows. Leaving or
// removal deletes the cursor and can never leave access to an orphan group.
func (s *Server) groupUnreadAPI(w http.ResponseWriter,r *http.Request){
 actor,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if actor.MustChange{fail(w,403,"Password change required");return}
 ctx:=r.Context()
 if r.Method=="GET"{
  rows,err:=s.db.Query(ctx,`SELECT m.group_id,COUNT(x.id),MAX(x.id)
   FROM collaboration_group_members m JOIN collaboration_group_messages x
   ON x.group_id=m.group_id AND x.id>m.last_read_id AND x.sender_id<>m.user_id
   WHERE m.user_id=$1 GROUP BY m.group_id ORDER BY MAX(x.id) DESC`,actor.ID)
  if err!=nil{fail(w,503,"Group unread counts unavailable");return};defer rows.Close()
  groups:=make([]map[string]any,0);var total int64
  for rows.Next(){var group,count,last int64
   if rows.Scan(&group,&count,&last)!=nil{fail(w,503,"Group unread counts unavailable");return}
   total+=count;groups=append(groups,map[string]any{"group":group,"count":count,"last":last})
  }
  if rows.Err()!=nil{fail(w,503,"Group unread counts unavailable");return}
  respond(w,200,map[string]any{"total":total,"groups":groups});return
 }
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 var req struct{Group,Through int64}
 if asJSON(r,&req)!=nil||req.Group<=0||req.Through<=0{fail(w,400,"Invalid group read cursor");return}
 tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Group unread counts unavailable");return};defer tx.Rollback(ctx)
 var member int64
 err=tx.QueryRow(ctx,`SELECT m.user_id FROM collaboration_groups g JOIN collaboration_group_members m
 ON m.group_id=g.id JOIN users u ON u.id=m.user_id AND u.active
 WHERE g.id=$1 AND m.user_id=$2 FOR SHARE OF g,u`,req.Group,actor.ID).Scan(&member)
 if errors.Is(err,pgx.ErrNoRows){fail(w,403,"Group access denied");return}
 if err!=nil{fail(w,503,"Group unread counts unavailable");return}
 tag,err:=tx.Exec(ctx,`UPDATE collaboration_group_members SET last_read_id=GREATEST(last_read_id,$3)
 WHERE group_id=$1 AND user_id=$2 AND EXISTS(SELECT 1 FROM collaboration_group_messages WHERE group_id=$1 AND id=$3)`,req.Group,actor.ID,req.Through)
 if err!=nil{fail(w,503,"Unable to mark group messages read");return}
 if tag.RowsAffected()!=1{fail(w,404,"Group message not found");return}
 if tx.Commit(ctx)!=nil{fail(w,503,"Unable to mark group messages read");return}
 respond(w,200,map[string]any{"ok":true})
}
