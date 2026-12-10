package main

import (
 "context"
 "crypto/tls"
 "errors"
 "fmt"
 "net"
 "net/mail"
 "net/smtp"
 "strconv"
 "strings"
 "time"
)

// smtpDeliveryConfig is internal; callers must authorize access and decrypt
// credentials before delivery. Never serialize this structure to clients.
type smtpDeliveryConfig struct {
 Host string
 Port int
 Mode string // starttls or implicit
 Username string
 Password string
 From string
}

func smtpEnvelopeAddress(value string) (string,error) {
 if strings.ContainsAny(value,"\r\n") { return "",errors.New("invalid mail address") }
 a,err:=mail.ParseAddress(value)
 if err!=nil || a.Address!=value { return "",errors.New("invalid mail address") }
 return a.Address,nil
}

func (c smtpDeliveryConfig) validate() error {
 if c.Host=="" || strings.ContainsAny(c.Host," \t\r\n/") || c.Port<1 || c.Port>65535 { return errors.New("invalid SMTP endpoint") }
 if c.Mode!="starttls" && c.Mode!="implicit" { return errors.New("SMTP requires TLS") }
 if (c.Username=="")!=(c.Password=="") { return errors.New("incomplete SMTP credentials") }
 _,err:=smtpEnvelopeAddress(c.From)
 return err
}

// deliverSMTP requires verified TLS before authentication or message delivery.
// The caller supplies a complete RFC 5322 message and authorized recipients.
func deliverSMTP(ctx context.Context,c smtpDeliveryConfig,recipients []string,message []byte) error {
 if err:=c.validate();err!=nil{return err}
 if len(recipients)==0 || len(recipients)>100 || len(message)==0 || len(message)>10*1024*1024 {return errors.New("invalid SMTP message size or recipients")}
 for _,recipient:=range recipients {if _,err:=smtpEnvelopeAddress(recipient);err!=nil{return err}}
 ctx,cancel:=context.WithTimeout(ctx,30*time.Second)
 defer cancel()
 endpoint:=net.JoinHostPort(c.Host,strconv.Itoa(c.Port))
 conn,err:=(&net.Dialer{}).DialContext(ctx,"tcp",endpoint)
 if err!=nil{return fmt.Errorf("SMTP connection failed: %w",err)}
 defer conn.Close()
 deadline,_:=ctx.Deadline()
 if err=conn.SetDeadline(deadline);err!=nil{return err}
 stop:=context.AfterFunc(ctx,func(){_ = conn.Close()})
 defer stop()
 tlsConfig:=&tls.Config{ServerName:c.Host,MinVersion:tls.VersionTLS12}
 if c.Mode=="implicit" {
  secured:=tls.Client(conn,tlsConfig)
  if err=secured.HandshakeContext(ctx);err!=nil{return errors.New("SMTP TLS handshake failed")}
  conn=secured
 }
 client,err:=smtp.NewClient(conn,c.Host)
 if err!=nil{return errors.New("SMTP greeting failed")}
 defer client.Close()
 if c.Mode=="starttls" {
  if ok,_:=client.Extension("STARTTLS");!ok{return errors.New("SMTP server does not offer STARTTLS")}
  if err=client.StartTLS(tlsConfig);err!=nil{return errors.New("SMTP TLS handshake failed")}
 }
 if c.Username!="" {
  if err=client.Auth(smtp.PlainAuth("",c.Username,c.Password,c.Host));err!=nil{return errors.New("SMTP authentication failed")}
 }
 if err=client.Mail(c.From);err!=nil{return errors.New("SMTP sender rejected")}
 for _,recipient:=range recipients {if err=client.Rcpt(recipient);err!=nil{return errors.New("SMTP recipient rejected")}}
 writer,err:=client.Data()
 if err!=nil{return errors.New("SMTP DATA rejected")}
 if _,err=writer.Write(message);err!=nil{return errors.New("SMTP message write failed")}
 if err=writer.Close();err!=nil{return errors.New("SMTP message rejected")}
 // DATA acceptance is the delivery boundary; QUIT failure must not cause retry.
 _=client.Quit()
 return nil
}
