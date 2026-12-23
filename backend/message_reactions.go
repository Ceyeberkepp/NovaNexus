package main

import (
 "net/http"
 "strconv"
 "strings"
)

var allowedMessageReactions=map[string]bool{"👍":true,"❤️":true,"😂":true,"😮":true,"😢":true,"🎉":true,"🔥":true,"👎":true}

type messageReaction struct {
 MessageID int64 `json:"messageId"`
 Emoji string `json:"emoji"`
 Count int64 `json:"count"`
 Mine bool `json:"mine"`
}

func (s *Server) messageReactionsAPI(w http.ResponseWriter,r *http.Request){
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 w.Header().Set("Cache-Control","no-store")
 ctx:=r.Context()
 switch r.Method{
 case http.MethodGet:
  peer,err:=strconv.ParseInt(r.URL.Query().Get("peer"),10,64)
  if err!=nil||peer<=0||peer==u.ID{fail(w,400,"Invalid conversation");return}
  rows,err:=s.db.Query(ctx,`SELECT r.message_id,r.emoji,count(*),bool_or(r.user_id=$1)
 FROM message_reactions r JOIN direct_messages m ON m.id=r.message_id
 WHERE m.id IN (SELECT id FROM direct_messages WHERE
 (sender_id=$1 AND recipient_id=$2) OR (sender_id=$2 AND recipient_id=$1)
 ORDER BY id DESC LIMIT 200)
 GROUP BY r.message_id,r.emoji ORDER BY r.message_id,r.emoji`,u.ID,peer)
  if err!=nil{fail(w,503,"Reactions unavailable");return};defer rows.Close()
  result:=make([]messageReaction,0)
  for rows.Next(){var reaction messageReaction;if rows.Scan(&reaction.MessageID,&reaction.Emoji,&reaction.Count,&reaction.Mine)!=nil{fail(w,503,"Reactions unavailable");return};result=append(result,reaction)}
  if rows.Err()!=nil{fail(w,503,"Reactions unavailable");return}
  respond(w,200,map[string]any{"reactions":result})
 case http.MethodPost:
  var request struct{MessageID int64 `json:"messageId"`;Emoji string `json:"emoji"`;Active *bool `json:"active"`}
  if asJSON(r,&request)!=nil||request.MessageID<=0||!allowedMessageReactions[request.Emoji]||request.Active==nil||strings.TrimSpace(request.Emoji)!=request.Emoji{fail(w,400,"Invalid reaction");return}
  tx,err:=s.db.Begin(ctx);if err!=nil{fail(w,503,"Reactions unavailable");return};defer tx.Rollback(ctx)
  var id int64
  if err=tx.QueryRow(ctx,"SELECT id FROM direct_messages WHERE id=$1 AND (sender_id=$2 OR recipient_id=$2) FOR KEY SHARE",request.MessageID,u.ID).Scan(&id);err!=nil{fail(w,404,"Message not found");return}
  if *request.Active{
   _,err=tx.Exec(ctx,"INSERT INTO message_reactions(message_id,user_id,emoji) VALUES($1,$2,$3) ON CONFLICT DO NOTHING",id,u.ID,request.Emoji)
  }else{
   _,err=tx.Exec(ctx,"DELETE FROM message_reactions WHERE message_id=$1 AND user_id=$2 AND emoji=$3",id,u.ID,request.Emoji)
  }
  if err!=nil||tx.Commit(ctx)!=nil{fail(w,503,"Unable to save reaction");return}
  respond(w,200,map[string]any{"messageId":id,"emoji":request.Emoji,"active":*request.Active})
 default:fail(w,405,"Method not allowed")
 }
}
