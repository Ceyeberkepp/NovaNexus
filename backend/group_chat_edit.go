package main

import (
 "context"
 "errors"
 "net/http"

 "github.com/jackc/pgx/v5"
)

// An omitted priority is accepted on legacy sends, but never on edits.
func groupMessagePriority(value string,allowDefault bool)(string,bool){
 if value==""&&allowDefault{return "normal",true}
 switch value{case "normal","important","urgent":return value,true}
 return "",false
}

// Called only after the existing group and active membership locks have been
// acquired. The group lock serializes editing and cursors, including commits.
func groupMessageEditPage(ctx context.Context,tx pgx.Tx,group,after int64,initial bool)([]map[string]any,int64,bool,error){
 edits:=make([]map[string]any,0)
 if initial{
  var cursor int64
  err:=tx.QueryRow(ctx,"SELECT COALESCE(MAX(edit_sequence),0) FROM collaboration_group_messages WHERE group_id=$1 AND edit_sequence>0",group).Scan(&cursor)
  return edits,cursor,false,err
 }
 rows,err:=tx.Query(ctx,`SELECT id,body,priority,revision,edit_sequence FROM collaboration_group_messages
 WHERE group_id=$1 AND edit_sequence>$2 AND edit_sequence>0 ORDER BY edit_sequence LIMIT 101`,group,after)
 if err!=nil{return nil,after,false,err}
 defer rows.Close()
 cursor:=after
 more:=false
 for rows.Next(){
  var id,sequence int64;var body,priority string;var revision int
  if err:=rows.Scan(&id,&body,&priority,&revision,&sequence);err!=nil{return nil,after,false,err}
  if len(edits)==100{more=true;break}
  edits=append(edits,map[string]any{"id":id,"text":body,"priority":priority,"revision":revision})
  cursor=sequence
 }
 if err:=rows.Err();err!=nil{return nil,after,false,err}
 return edits,cursor,more,nil
}

// Ownership, expected revision, and no-attachment eligibility are enforced
// atomically by the update. A rejected edit never reveals another sender's data.
func groupMessageEdit(w http.ResponseWriter,r *http.Request,tx pgx.Tx,group,actor int64){
 var req struct{ID int64; Revision *int; Text,Priority string}
 if asJSON(r,&req)!=nil||req.ID<=0||req.Revision==nil||*req.Revision<0{fail(w,400,"Invalid message revision");return}
 body,valid:=groupChatText(req.Text)
 priority,validPriority:=groupMessagePriority(req.Priority,false)
 if !valid||!validPriority{fail(w,400,"Invalid message text or priority");return}
 var revision int
 err:=tx.QueryRow(r.Context(),`UPDATE collaboration_group_messages SET
 original_body_hash=COALESCE(original_body_hash,sha256(convert_to(body,'UTF8'))),original_priority=COALESCE(original_priority,priority),
 body=$5,priority=$6,revision=revision+1,edit_sequence=nextval('collaboration_group_edit_sequence')
 WHERE group_id=$1 AND sender_id=$2 AND id=$3 AND revision=$4
 AND NOT EXISTS(SELECT 1 FROM collaboration_group_attachments a WHERE a.message_id=collaboration_group_messages.id)
 RETURNING revision`,group,actor,req.ID,*req.Revision,body,priority).Scan(&revision)
 if errors.Is(err,pgx.ErrNoRows){fail(w,409,"Message cannot be edited or has changed; refresh the conversation");return}
 if err!=nil||tx.Commit(r.Context())!=nil{fail(w,503,"Unable to edit message");return}
 respond(w,200,map[string]any{"message":map[string]any{"id":req.ID,"text":body,"priority":priority,"revision":revision}})
}
