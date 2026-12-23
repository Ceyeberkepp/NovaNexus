package main

import (
 "context"
 "net"
 "net/http"
 "net/http/httptest"
 "testing"
 "time"
)

func TestDashboardSignalingHealth(t *testing.T){
 for _,tc:=range []struct{code int;want string}{{200,"reachable"},{503,"unknown"},{302,"unknown"}}{
  s:=httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter,r *http.Request){w.WriteHeader(tc.code)}))
  got:=signalingHealth(context.Background(),s.URL)
  s.Close()
  if got.Status!=tc.want{t.Fatalf("status %d: got %s want %s",tc.code,got.Status,tc.want)}
 }
}

func TestDashboardSTUN(t *testing.T){
 for _,valid:=range []bool{true,false}{
  listener,err:=net.ListenPacket("udp4","127.0.0.1:0")
  if err!=nil{t.Fatal(err)}
  done:=make(chan struct{})
  go func(){
   defer close(done)
   _=listener.SetDeadline(time.Now().Add(2*time.Second))
   var req [20]byte
   n,peer,e:=listener.ReadFrom(req[:])
   if e!=nil||n!=20{return}
   req[0],req[1]=1,1
   if !valid{req[8]^=1}
   _,_=listener.WriteTo(req[:],peer)
  }()
  got:=stunHealth(context.Background(),listener.LocalAddr().String())
  listener.Close()
  <-done
  want:="unverified";if valid{want="reachable"}
  if got.Status!=want{t.Fatalf("valid %v: got %s want %s",valid,got.Status,want)}
 }
}
