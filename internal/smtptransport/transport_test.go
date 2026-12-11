package smtptransport

import (
 "bufio"
 "context"
 "fmt"
 "net"
 "strconv"
 "strings"
 "testing"
)

func TestRejectInvalidConfiguration(t *testing.T) {
 for _, cfg := range []Config{
  {Host:"localhost",Port:25,Mode:"plain"},
  {Host:"localhost",Port:0,Mode:"starttls"},
  {Host:"localhost",Port:587,Mode:"starttls",Username:"user"},
 } {
  if Send(context.Background(),cfg,"a@example.com",[]string{"b@example.com"},nil)==nil { t.Fatal("invalid configuration accepted") }
 }
}

func TestRefuseServerWithoutSTARTTLS(t *testing.T) {
 listener,err:=net.Listen("tcp","127.0.0.1:0")
 if err!=nil { t.Fatal(err) }
 defer listener.Close()
 done:=make(chan error,1)
 go func(){
  conn,err:=listener.Accept()
  if err!=nil { done<-err; return }
  defer conn.Close()
  fmt.Fprint(conn,"220 localhost SMTP\r\n")
  reader:=bufio.NewReader(conn)
  line,err:=reader.ReadString('\n')
  if err!=nil { done<-err;return }
  if !strings.HasPrefix(line,"EHLO ") { done<-fmt.Errorf("unexpected greeting: %q",line);return }
  fmt.Fprint(conn,"250 localhost\r\n")
  line,err=reader.ReadString('\n')
  if err==nil { done<-fmt.Errorf("unexpected plaintext command: %q",line);return }
  done<-nil
 }()
 host,port,_:=net.SplitHostPort(listener.Addr().String())
 n,_:=strconv.Atoi(port)
 err=Send(context.Background(),Config{Host:host,Port:n,Mode:"starttls",Username:"user",Password:"secret"},"a@example.com",[]string{"b@example.com"},nil)
 if err==nil || !strings.Contains(err.Error(),"STARTTLS") { t.Fatalf("expected TLS refusal, got %v",err) }
 if err:=<-done;err!=nil { t.Fatal(err) }
}
