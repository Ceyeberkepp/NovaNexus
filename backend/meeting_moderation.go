package main

import (
 "bytes"
 "context"
 "crypto/hmac"
 "crypto/sha256"
 "encoding/base64"
 "encoding/json"
 "errors"
 "fmt"
 "io"
 "net/http"
 "os"
 "strconv"
 "strings"
 "time"
)

const moderationOrigin = "http://livekit:7880"
const unmuteTopic = "nexus.moderation.unmute"

type moderationRequest struct {
 Room string
 BreakoutID int64
 Identity string
 Action string
}

func (q moderationRequest) valid(actor int64) bool {
 return eightDigitRoom.MatchString(q.Room) && q.BreakoutID >= 0 &&
  len(q.Identity)>0 && len(q.Identity)<=128 && strings.TrimSpace(q.Identity)==q.Identity &&
  q.Identity!=strconv.FormatInt(actor,10) &&
  (q.Action=="mute" || q.Action=="lower-hand" || q.Action=="request-unmute")
}

func moderationToken(key,secret,room string,now time.Time) (string,error) {
 header,e:=jwtPart(map[string]string{"alg":"HS256","typ":"JWT"});if e!=nil{return "",e}
 payload,e:=jwtPart(map[string]any{"iss":key,"sub":"nexus-moderation","nbf":now.Add(-5*time.Second).Unix(),"exp":now.Add(time.Minute).Unix(),"video":map[string]any{"room":room,"roomAdmin":true}});if e!=nil{return "",e}
 signing:=header+"."+payload
 mac:=hmac.New(sha256.New,[]byte(secret));_,_=mac.Write([]byte(signing))
 return signing+"."+base64.RawURLEncoding.EncodeToString(mac.Sum(nil)),nil
}

type moderationClient struct { origin,token string; http *http.Client }

func (c moderationClient) call(ctx context.Context, method string, body any, result any) error {
 data,e:=json.Marshal(body);if e!=nil{return e}
 req,e:=http.NewRequestWithContext(ctx,"POST",c.origin+"/twirp/livekit.RoomService/"+method,bytes.NewReader(data));if e!=nil{return e}
 req.Header.Set("Authorization","Bearer "+c.token)
 req.Header.Set("Content-Type","application/json")
 res,e:=c.http.Do(req);if e!=nil{return e}
 defer res.Body.Close()
 if res.StatusCode!=200{return fmt.Errorf("media moderation service HTTP %d",res.StatusCode)}
 if result==nil{return nil}
 return json.NewDecoder(io.LimitReader(res.Body,2<<20)).Decode(result)
}

type moderationTrack struct {
 SID string
 Source json.RawMessage
 Muted bool
}

func (c moderationClient) apply(ctx context.Context, room string, q moderationRequest) error {
 target:=map[string]any{"room":room,"identity":q.Identity}
 var participant struct { Identity string; Tracks []moderationTrack }
 if e:=c.call(ctx,"GetParticipant",target,&participant);e!=nil{return e}
 if participant.Identity!=q.Identity{return errors.New("participant identity mismatch")}
 switch q.Action {
 case "lower-hand":
  target["attributes"]=map[string]string{"nexus.handRaised":""}
  return c.call(ctx,"UpdateParticipant",target,nil)
 case "request-unmute":
  return c.call(ctx,"SendData",map[string]any{"room":room,"data":[]byte("request-unmute"),"kind":0,"destinationIdentities":[]string{q.Identity},"topic":unmuteTopic},nil)
 case "mute":
  for _,track:=range participant.Tracks {
   if track.SID=="" || (string(track.Source)!="\"MICROPHONE\"" && string(track.Source)!="2"){continue}
   if track.Muted{continue}
   if e:=c.call(ctx,"MutePublishedTrack",map[string]any{"room":room,"identity":q.Identity,"trackSid":track.SID,"muted":true},nil);e!=nil{return e}
  }
  return nil
 default:return errors.New("unknown moderation action")
 }
}

func (s *Server) meetingModerationAPI(w http.ResponseWriter,r *http.Request) {
 if r.Method!="POST"{fail(w,405,"Method not allowed");return}
 u,e:=s.who(r);if e!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 var q moderationRequest
 if asJSON(r,&q)!=nil||!q.valid(u.ID){fail(w,400,"Invalid moderation request");return}
 var owner int64
 if e=s.db.QueryRow(r.Context(),"SELECT owner_id FROM meeting_rooms WHERE room=$1 AND closed=FALSE",q.Room).Scan(&owner);e!=nil||owner!=u.ID{fail(w,403,"Only the meeting host can moderate participants");return}
 liveRoom:=q.Room
 if q.BreakoutID>0{
  var exists bool
  e=s.db.QueryRow(r.Context(),"SELECT EXISTS(SELECT 1 FROM meeting_breakouts WHERE parent=$1 AND id=$2)",q.Room,q.BreakoutID).Scan(&exists)
  if e!=nil||!exists{fail(w,403,"Breakout room unavailable");return}
  liveRoom="br_"+q.Room+"_"+strconv.FormatInt(q.BreakoutID,10)
 }
 key,secret:=os.Getenv("LIVEKIT_API_KEY"),os.Getenv("LIVEKIT_API_SECRET")
 if key==""||len(secret)<32{fail(w,503,"Moderation service unavailable");return}
 token,e:=moderationToken(key,secret,liveRoom,time.Now());if e!=nil{fail(w,500,"Moderation service unavailable");return}
 ctx,cancel:=context.WithTimeout(r.Context(),5*time.Second);defer cancel()
 client:=moderationClient{origin:moderationOrigin,token:token,http:&http.Client{Timeout:5*time.Second,CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}}
 if e=client.apply(ctx,liveRoom,q);e!=nil{fail(w,502,"Participant action could not be completed. Try again.");return}
 s.audit(r,u.ID,"meeting.moderation."+q.Action,liveRoom+":"+q.Identity)
 respond(w,200,map[string]bool{"ok":true})
}
