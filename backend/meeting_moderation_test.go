package main

import (
 "context"
 "encoding/base64"
 "encoding/json"
 "net/http"
 "net/http/httptest"
 "strings"
 "testing"
 "time"
)

func TestModerationRequestValidation(t *testing.T) {
 q:=moderationRequest{Room:"12345678",Identity:"42",Action:"mute"}
 if !q.valid(12){t.Fatal("valid request rejected")}
 for _,bad:=range []moderationRequest{
  {Room:"12345678",Identity:"12",Action:"mute"},
  {Room:"12345678",Identity:"42",Action:"unmute"},
  {Room:"bad",Identity:"42",Action:"mute"},
  {Room:"12345678",BreakoutID:-1,Identity:"42",Action:"mute"},
  {Room:"12345678",Identity:"",Action:"mute"},
 }{if bad.valid(12){t.Fatalf("invalid request accepted: %+v",bad)}}
}

func TestModerationTokenScope(t *testing.T){
 token,e:=moderationToken("key","secret","12345678",time.Unix(100,0))
 if e!=nil{t.Fatal(e)}
 parts:=strings.Split(token,".");if len(parts)!=3{t.Fatal("invalid token")}
 raw,e:=base64.RawURLEncoding.DecodeString(parts[1]);if e!=nil{t.Fatal(e)}
 var claims struct{Exp int; Video map[string]any}
 if e=json.Unmarshal(raw,&claims);e!=nil{t.Fatal(e)}
 if claims.Exp!=160||claims.Video["room"]!="12345678"||claims.Video["roomAdmin"]!=true||claims.Video["roomJoin"]!=nil{t.Fatalf("wrong token scope: %+v",claims)}
}

func TestModerationOnlyMutesMicrophoneAndSendsTargetedRequests(t *testing.T){
 for _,action:=range []string{"mute","lower-hand","request-unmute"} {
  t.Run(action,func(t *testing.T){
   calls:=0
   srv:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){
    calls++
    var body map[string]any
    if e:=json.NewDecoder(r.Body).Decode(&body);e!=nil{t.Error(e)}
    if r.Header.Get("Authorization")!="Bearer test"||body["room"]!="12345678"{t.Error("missing scope")}
    switch r.URL.Path {
    case "/twirp/livekit.RoomService/GetParticipant":
     if body["identity"]!="42"{t.Error("wrong target")}
     w.Write([]byte(`{"identity":"42","tracks":[{"sid":"mic","source":"MICROPHONE"},{"sid":"screen","source":"SCREEN_SHARE_AUDIO"},{"sid":"already","source":2,"muted":true}]}`))
    case "/twirp/livekit.RoomService/MutePublishedTrack":
     if action!="mute"||body["identity"]!="42"||body["trackSid"]!="mic"||body["muted"]!=true{t.Errorf("unexpected mute: %v",body)}
     w.Write([]byte("{}"))
    case "/twirp/livekit.RoomService/UpdateParticipant":
     attrs,_:=body["attributes"].(map[string]any)
     if action!="lower-hand"||body["identity"]!="42"||len(attrs)!=1||attrs["nexus.handRaised"]!=""{t.Errorf("unexpected update: %v",body)}
     w.Write([]byte("{}"))
    case "/twirp/livekit.RoomService/SendData":
     ids,_:=body["destinationIdentities"].([]any)
     if action!="request-unmute"||len(ids)!=1||ids[0]!="42"||body["topic"]!=unmuteTopic||body["data"]!=base64.StdEncoding.EncodeToString([]byte("request-unmute")){t.Errorf("unexpected request: %v",body)}
     w.Write([]byte("{}"))
    default:t.Errorf("unexpected endpoint: %s",r.URL.Path);w.WriteHeader(400)
    }
   }))
   defer srv.Close()
   c:=moderationClient{origin:srv.URL,token:"test",http:srv.Client()}
   if e:=c.apply(context.Background(),"12345678",moderationRequest{Identity:"42",Action:action});e!=nil{t.Fatal(e)}
   if calls!=2{t.Fatalf("expected lookup then action, got %d",calls)}
  })
 }
}
