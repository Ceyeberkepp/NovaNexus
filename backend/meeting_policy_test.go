package main

import (
 "testing"
 "time"
)

func TestMeetingPolicyResolution(t *testing.T) {
 n:=func(v int)*int{return &v}
 now:=time.Date(2026,12,2,12,0,0,0,time.UTC)
 expired:=now
 future:=now.Add(time.Minute)
 defaults:=meetingPolicy{DurationMinutes:n(60),ParticipantCap:n(100)}
 groups:=[]meetingPolicy{
  {DurationMinutes:n(30),ParticipantCap:n(50)},
  {DurationMinutes:n(0),ParticipantCap:n(20)},
  {DurationMinutes:n(1),ParticipantCap:n(1),ExpiresAt:&expired},
 }
 for _,tc:=range []struct{name string; user meetingPolicy; duration,cap int}{
  {"strictest groups",meetingPolicy{},30,20},
  {"explicit unlimited",meetingPolicy{DurationMinutes:n(0)},0,20},
  {"temporary exception",meetingPolicy{ParticipantCap:n(200),ExpiresAt:&future},30,200},
  {"expired exception",meetingPolicy{ParticipantCap:n(200),ExpiresAt:&expired},30,20},
 } {
  t.Run(tc.name,func(t *testing.T){
   for _,order:=range [][]meetingPolicy{groups,{groups[2],groups[1],groups[0]}} {
    got,err:=resolveMeetingPolicy(now,defaults,order,tc.user)
    if err!=nil {t.Fatal(err)}
    if *got.DurationMinutes!=tc.duration || *got.ParticipantCap!=tc.cap {t.Fatalf("unexpected policy: %d/%d",*got.DurationMinutes,*got.ParticipantCap)}
   }
  })
 }
 got,err:=resolveMeetingPolicy(now,defaults,nil,meetingPolicy{})
 if err!=nil || *got.DurationMinutes!=60 || *got.ParticipantCap!=100 {t.Fatal("defaults not inherited")}
 if _,err:=resolveMeetingPolicy(now,defaults,nil,meetingPolicy{ParticipantCap:n(-1)});err==nil {t.Fatal("negative capacity accepted")}
 if _,err:=resolveMeetingPolicy(now,defaults,nil,meetingPolicy{DurationMinutes:n(10081)});err==nil {t.Fatal("invalid duration accepted")}
}
func TestMeetingPolicyDeadline(t *testing.T){
 start:=time.Date(2026,12,2,12,0,0,0,time.UTC)
 first:=meetingPolicyDeadline(start,30)
 reconnect:=meetingPolicyDeadline(start,30)
 if !first.Equal(start.Add(30*time.Minute)) || !first.Equal(*reconnect) {t.Fatal("deadline changed")}
 if meetingPolicyDeadline(start,0)!=nil {t.Fatal("unlimited has deadline")}
}
