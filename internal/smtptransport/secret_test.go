package smtptransport

import (
 "bytes"
 "testing"
)

func TestPasswordEncryption(t *testing.T){
 key:=bytes.Repeat([]byte{7},32)
 a,err:=SealPassword(key,"settings","test-password")
 if err!=nil{t.Fatal(err)}
 b,err:=SealPassword(key,"settings","test-password")
 if err!=nil || a==b{t.Fatal("expected unique ciphertext")}
 plain,err:=OpenPassword(key,"settings",a)
 if err!=nil || plain!="test-password"{t.Fatal("round trip failed")}
 if _,err:=OpenPassword(key,"other",a);err==nil{t.Fatal("scope mismatch accepted")}
 if _,err:=OpenPassword(bytes.Repeat([]byte{8},32),"settings",a);err==nil{t.Fatal("wrong key accepted")}
 if _,err:=OpenPassword(key,"settings",a[:len(a)-4]);err==nil{t.Fatal("truncated ciphertext accepted")}
 if _,err:=SealPassword(key[:16],"settings","test-password");err==nil{t.Fatal("short key accepted")}
}
