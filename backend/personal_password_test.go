package main
import "testing"
func TestPersonalPasswordEncryption(t *testing.T){
 t.Setenv("NOVANEXUS_PERSONAL_PASSWORD_KEY","01234567890123456789012345678901")
 p,e:=randomPersonalPassword();if e!=nil||len(p)!=12{t.Fatal("generation failed")}
 a,e:=sealPersonalPassword("12345678",1,p);if e!=nil||a==p{t.Fatal("seal failed")}
 b,e:=sealPersonalPassword("12345678",1,p);if e!=nil||a==b{t.Fatal("nonce reuse")}
 got,e:=openPersonalPassword("12345678",1,a);if e!=nil||got!=p{t.Fatal("round trip failed")}
 if _,e=openPersonalPassword("12345678",2,a);e==nil{t.Fatal("owner binding missing")}
 if _,e=openPersonalPassword("87654321",1,a);e==nil{t.Fatal("room binding missing")}
}
