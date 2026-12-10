package main

import (
 "context"
 "net"
 "testing"
 "time"
)

func TestSMTPDeliveryValidation(t *testing.T) {
 c:=smtpDeliveryConfig{Host:"mail.example.org",Port:587,Mode:"starttls",From:"sender@example.org"}
 if err:=c.validate();err!=nil{t.Fatal(err)}
 for _,mode:=range []string{"","plain","opportunistic"} {
  bad:=c;bad.Mode=mode
  if bad.validate()==nil{t.Fatalf("accepted insecure mode %q",mode)}
 }
 for _,address:=range []string{"sender@example.org\r\nBcc: victim@example.org","Name <sender@example.org>","invalid"} {
  if _,err:=smtpEnvelopeAddress(address);err==nil{t.Fatalf("accepted invalid envelope %q",address)}
 }
 bad:=c;bad.Username="user"
 if bad.validate()==nil{t.Fatal("accepted incomplete credentials")}
}

func TestSMTPRejectsMissingSTARTTLS(t *testing.T) {
 listener,err:=net.Listen("tcp","127.0.0.1:0")
 if err!=nil{t.Fatal(err)}
 defer listener.Close()
 done:=make(chan struct{})
 go func(){
  defer close(done)
  conn,err:=listener.Accept();if err!=nil{return}
  defer conn.Close()
  _=conn.SetDeadline(time.Now().Add(3*time.Second))
  _,_=conn.Write([]byte("220 localhost SMTP\r\n"))
  buf:=make([]byte,1024)
  if _,err=conn.Read(buf);err!=nil{return}
  _,_=conn.Write([]byte("250 localhost\r\n"))
 }()
 c:=smtpDeliveryConfig{Host:"127.0.0.1",Port:listener.Addr().(*net.TCPAddr).Port,Mode:"starttls",From:"sender@example.org"}
 ctx,cancel:=context.WithTimeout(context.Background(),3*time.Second);defer cancel()
 err=deliverSMTP(ctx,c,[]string{"recipient@example.org"},[]byte("Subject: Test\r\n\r\nTest"))
 if err==nil || err.Error()!="SMTP server does not offer STARTTLS"{t.Fatalf("expected TLS refusal, got %v",err)}
 <-done
}
