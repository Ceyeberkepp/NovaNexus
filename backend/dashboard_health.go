package main

import (
 "context"
 "net/http"
 "net"
 "crypto/rand"
 "encoding/binary"
 "strings"
 "os"
 "time"
)

type dashboardService struct {
 Status string `json:"status"`
 Detail string `json:"detail"`
 Bytes *int64 `json:"bytes,omitempty"`
}

// Probe the existing private signaling bridge (or LiveKit on bridge deployments).
// A successful HTTP response is not proof of UDP or external media connectivity.
func signalingHealth(ctx context.Context, endpoint string) dashboardService {
 req,err:=http.NewRequestWithContext(ctx,http.MethodGet,endpoint,nil)
 if err!=nil{return dashboardService{Status:"unknown",Detail:"Invalid signaling endpoint"}}
 client:=&http.Client{Timeout:2*time.Second,CheckRedirect:func(*http.Request,[]*http.Request)error{return http.ErrUseLastResponse}}
 res,err:=client.Do(req)
 if err!=nil{return dashboardService{Status:"unreachable",Detail:"Private signaling probe failed"}}
 defer res.Body.Close()
 if res.StatusCode>=200&&res.StatusCode<300{return dashboardService{Status:"reachable",Detail:"Private signaling HTTP reachable; media path not tested"}}
 return dashboardService{Status:"unknown",Detail:"Signaling endpoint returned a non-success response"}
}

// STUN Binding checks the local listener only, not authenticated TURN relay allocation.
func stunHealth(ctx context.Context, address string) dashboardService {
 d:=net.Dialer{Timeout:time.Second}
 conn,err:=d.DialContext(ctx,"udp",address)
 if err!=nil{return dashboardService{Status:"unverified",Detail:"Local STUN listener not verified"}}
 defer conn.Close()
 _=conn.SetDeadline(time.Now().Add(time.Second))
 var req [20]byte
 binary.BigEndian.PutUint16(req[:2],1)
 binary.BigEndian.PutUint32(req[4:8],0x2112a442)
 if _,err=rand.Read(req[8:]);err!=nil{return dashboardService{Status:"unknown",Detail:"Probe unavailable"}}
 if _,err=conn.Write(req[:]);err!=nil{return dashboardService{Status:"unverified",Detail:"Local STUN listener not verified"}}
 var response [2048]byte
 n,err:=conn.Read(response[:])
 if err!=nil||n<20||binary.BigEndian.Uint16(response[:2])!=0x0101||string(response[4:20])!=string(req[4:20]){return dashboardService{Status:"unverified",Detail:"No valid local STUN response; TURN relay not tested"}}
 return dashboardService{Status:"reachable",Detail:"Local STUN responded; authenticated TURN and external connectivity not tested"}
}

func(s *Server) dashboardHealthAPI(w http.ResponseWriter,r *http.Request){
 if r.Method!=http.MethodGet{fail(w,405,"Method not allowed");return}
 u,err:=s.who(r)
 if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 w.Header().Set("Cache-Control","no-store")
 ctx,cancel:=context.WithTimeout(r.Context(),3*time.Second);defer cancel()
 mediaResult:=make(chan dashboardService,1)
 turnResult:=make(chan dashboardService,1)
 go func(){mediaResult<-signalingHealth(ctx,"http://livekit:7880/")}()
 go func(){host:=strings.TrimSpace(os.Getenv("NEXUS_MONITOR_STUN_HOST"));if host==""{host="livekit"};turnResult<-stunHealth(ctx,net.JoinHostPort(host,"3478"))}()
 media:=<-mediaResult
 turn:=<-turnResult
 if os.Getenv("LIVEKIT_API_KEY")==""||os.Getenv("LIVEKIT_API_SECRET")==""{media=dashboardService{Status:"unknown",Detail:"Media credentials not configured"}}
 services:=map[string]dashboardService{
 "media":media,
 "turn":turn,
 "recording":{Status:"unverified",Detail:"No server recording worker health endpoint configured"},
 "storage":{Status:"unknown",Detail:"Database storage metrics unavailable"},
 }
 if u.Role=="Admin"{
 var size int64
 if err:=s.db.QueryRow(ctx,"SELECT pg_database_size(current_database())").Scan(&size);err==nil{
 services["storage"]=dashboardService{Status:"measured",Detail:"PostgreSQL database size; host disk capacity not measured",Bytes:&size}
 }
 }else{services["storage"]=dashboardService{Status:"restricted",Detail:"Storage measurements require administrator access"}}
 respond(w,200,map[string]any{"services":services})
}
