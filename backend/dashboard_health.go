package main

import (
 "context"
 "net/http"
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

func(s *Server) dashboardHealthAPI(w http.ResponseWriter,r *http.Request){
 if r.Method!=http.MethodGet{fail(w,405,"Method not allowed");return}
 u,err:=s.who(r)
 if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 w.Header().Set("Cache-Control","no-store")
 ctx,cancel:=context.WithTimeout(r.Context(),3*time.Second);defer cancel()
 media:=signalingHealth(ctx,"http://livekit:7880/")
 if os.Getenv("LIVEKIT_API_KEY")==""||os.Getenv("LIVEKIT_API_SECRET")==""{media=dashboardService{Status:"unknown",Detail:"Media credentials not configured"}}
 services:=map[string]dashboardService{
 "media":media,
 "turn":{Status:"unverified",Detail:"TURN/STUN requires a dedicated connectivity probe"},
 "recording":{Status:"unverified",Detail:"No recording worker health endpoint configured"},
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
