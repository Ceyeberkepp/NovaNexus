package main

import (
 "testing"
 "time"
 "errors"
)

func TestMeetingAdmission(t *testing.T) {
 now := time.Date(2026,12,2,12,0,0,0,time.UTC)
 deadline := now.Add(time.Minute)
 for _, tc := range []struct{
  name string
  at time.Time
  deadline *time.Time
  capacity, occupied int
  existing bool
  want error
 }{
  {"guest before deadline",now,&deadline,2,1,false,nil},
  {"guest at deadline",deadline,&deadline,2,1,false,errMeetingExpired},
  {"reconnect after deadline",deadline.Add(time.Second),&deadline,2,2,true,errMeetingExpired},
  {"full room",now,&deadline,2,2,false,errMeetingFull},
  {"existing member reconnect",now,&deadline,2,2,true,nil},
  {"unlimited",now,nil,0,1000,false,nil},
 } {
  t.Run(tc.name,func(t *testing.T){
   if got:=checkMeetingAdmission(tc.at,tc.deadline,tc.capacity,tc.occupied,tc.existing); !errors.Is(got,tc.want) {
    t.Fatalf("got %v; want %v",got,tc.want)
   }
  })
 }
 if checkMeetingAdmission(now,nil,-1,0,false)==nil {t.Fatal("negative capacity accepted")}
 if checkMeetingAdmission(now,nil,10,-1,false)==nil {t.Fatal("negative occupancy accepted")}
}
