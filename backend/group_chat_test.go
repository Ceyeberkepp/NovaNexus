package main

import (
 "strings"
 "testing"
)

func TestGroupChatText(t *testing.T){
 for _,tc:=range []struct{in,want string;ok bool}{
  {" hello ","hello",true},
  {"   ","",false},
  {"hello\x00world","hello\x00world",false},
  {strings.Repeat("a",4000),strings.Repeat("a",4000),true},
  {strings.Repeat("a",4001),strings.Repeat("a",4001),false},
  {strings.Repeat("é",2000),strings.Repeat("é",2000),true},
  {strings.Repeat("é",2001),strings.Repeat("é",2001),false},
 }{
  got,ok:=groupChatText(tc.in)
  if ok!=tc.ok||got!=tc.want{t.Fatalf("unexpected validation for %d bytes: %v",len(tc.in),ok)}
 }
}
func TestGroupChatNonce(t *testing.T){
 for _,s:=range []string{"abcdef0123456789","3189b937-3d1d-4e25-8a0f-e28922562a72"}{
  if !groupChatNonce.MatchString(s){t.Fatalf("valid nonce rejected")}
 }
 for _,s:=range []string{"","short","abcdefghijklmno!",strings.Repeat("a",65)}{
  if groupChatNonce.MatchString(s){t.Fatalf("invalid nonce accepted")}
 }
}
