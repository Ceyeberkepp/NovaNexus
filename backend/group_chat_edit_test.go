package main

import (
 "context"
 "net/http/httptest"
 "os"
 "strings"
 "testing"

 "github.com/jackc/pgx/v5"
)

func TestGroupMessagePriority(t *testing.T){
 for _,tc:=range []struct{value string;legacy,ok bool;want string}{
  {"",true,true,"normal"},{"",false,false,""},{"normal",false,true,"normal"},
  {"important",false,true,"important"},{"urgent",false,true,"urgent"},
  {"URGENT",true,false,""},{"other",true,false,""},
 }{got,ok:=groupMessagePriority(tc.value,tc.legacy);if got!=tc.want||ok!=tc.ok{t.Fatalf("unexpected priority %q",tc.value)}}
}

// Isolated temporary tables and sequence, never production tables. The opt-in
// DSN is enabled only by CI's disposable PostgreSQL service.
func TestGroupMessageEditDatabase(t *testing.T){
 dsn:=os.Getenv("NEXUS_GROUP_EDIT_TEST_DSN")
 if dsn==""{t.Skip("requires isolated PostgreSQL test DSN")}
 ctx:=context.Background()
 conn,err:=pgx.Connect(ctx,dsn);if err!=nil{t.Fatal(err)};defer conn.Close(ctx)
 for _,sql:=range []string{
  "CREATE TEMP TABLE collaboration_group_messages(id BIGINT PRIMARY KEY,group_id BIGINT NOT NULL,sender_id BIGINT NOT NULL,body TEXT NOT NULL,priority TEXT NOT NULL DEFAULT 'normal',revision INT NOT NULL DEFAULT 0,original_body_hash BYTEA,original_priority TEXT,edit_sequence BIGINT NOT NULL DEFAULT 0)",
  "CREATE TEMP TABLE collaboration_group_attachments(message_id BIGINT PRIMARY KEY)",
  "CREATE TEMP SEQUENCE collaboration_group_edit_sequence",
  "INSERT INTO collaboration_group_messages(id,group_id,sender_id,body) VALUES(1,7,10,'original'),(2,7,20,'other'),(3,8,10,'other group'),(4,7,10,'attachment')",
  "INSERT INTO collaboration_group_attachments(message_id) VALUES(4)",
 }{if _,err=conn.Exec(ctx,sql);err!=nil{t.Fatal(err)}}
 edit:=func(body string,want int){
  t.Helper();tx,err:=conn.Begin(ctx);if err!=nil{t.Fatal(err)};defer tx.Rollback(ctx)
  w:=httptest.NewRecorder();r:=httptest.NewRequest("PATCH","/api/collaboration/groups/messages?group=7",strings.NewReader(body))
  r.Header.Set("Content-Type","application/json")
  groupMessageEdit(w,r,tx,7,10)
  if w.Code!=want{t.Fatalf("edit status %d want %d: %s",w.Code,want,w.Body.String())}
 }
 edit(`{"id":1,"revision":0,"text":"first edit","priority":"important"}`,200)
 edit(`{"id":1,"revision":0,"text":"stale","priority":"urgent"}`,409)
 edit(`{"id":2,"revision":0,"text":"other sender","priority":"urgent"}`,409)
 edit(`{"id":3,"revision":0,"text":"wrong group","priority":"urgent"}`,409)
 edit(`{"id":4,"revision":0,"text":"attachment edit","priority":"urgent"}`,409)
 edit(`{"id":1,"revision":1,"text":"second edit","priority":"urgent"}`,200)
 var body,priority string;var revision int;var originalMatches bool
 if err:=conn.QueryRow(ctx,"SELECT body,priority,revision,original_body_hash=sha256(convert_to('original','UTF8')) AND original_priority='normal' FROM collaboration_group_messages WHERE id=1").Scan(&body,&priority,&revision,&originalMatches);err!=nil{t.Fatal(err)}
 if body!="second edit"||priority!="urgent"||revision!=2||!originalMatches{t.Fatal("wrong stored group revision")}
 tx,err:=conn.Begin(ctx);if err!=nil{t.Fatal(err)};defer tx.Rollback(ctx)
 edits,cursor,more,err:=groupMessageEditPage(ctx,tx,7,0,false)
 if err!=nil||more||cursor!=2||len(edits)!=1||edits[0]["revision"]!=2||edits[0]["text"]!="second edit"{t.Fatalf("wrong edit page: %#v %d %v %v",edits,cursor,more,err)}
 edits,initial,more,err:=groupMessageEditPage(ctx,tx,7,0,true)
 if err!=nil||more||initial!=cursor||len(edits)!=0{t.Fatal("wrong initial cursor")}
 edits,next,more,err:=groupMessageEditPage(ctx,tx,7,cursor,false)
 if err!=nil||more||next!=cursor||len(edits)!=0{t.Fatal("wrong exhausted cursor")}
}
