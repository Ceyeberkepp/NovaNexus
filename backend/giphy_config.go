package main

import (
 "net/http"
 "os"
 "strings"
)

// These are public browser API keys, not privileged account credentials.
// GIPHY API and media requests are made directly by the browser.
func(s *Server)giphyConfigAPI(w http.ResponseWriter,r *http.Request){
 u,err:=s.who(r);if err!=nil{fail(w,401,"Sign in required");return}
 if u.MustChange{fail(w,403,"Password change required");return}
 if r.Method!="GET"{fail(w,405,"Method not allowed");return}
 var name string
 switch r.URL.Query().Get("scope"){case "direct":name="NEXUS_GIPHY_CHAT_KEY";case "group":name="NEXUS_GIPHY_GROUP_KEY";default:fail(w,400,"Invalid GIF scope");return}
 key:=strings.TrimSpace(os.Getenv(name))
 if len(key)>128{key=""}
 respond(w,200,map[string]any{"key":key})
}
