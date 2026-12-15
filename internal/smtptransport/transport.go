// Package smtptransport sends mail over authenticated, verified TLS connections.
package smtptransport

import (
 "context"
 "crypto/tls"
 "errors"
 "fmt"
 "net"
 "net/smtp"
 "strconv"
 "strings"
 "time"
)

type Config struct {
 Host string
 Port int
 Mode string // starttls or implicit
 Username string
 Password string
}

// Send requires TLS before authentication or envelope submission.
// message must be a complete RFC 5322 message.
func Send(ctx context.Context, cfg Config, from string, recipients []string, message []byte) error {
 if cfg.Host == "" || cfg.Port < 1 || cfg.Port > 65535 || strings.ContainsAny(cfg.Host, "\r\n") {
  return errors.New("invalid SMTP endpoint")
 }
 if cfg.Mode != "starttls" && cfg.Mode != "implicit" { return errors.New("SMTP TLS is required") }
 if (cfg.Username == "") != (cfg.Password == "") { return errors.New("incomplete SMTP credentials") }
 if from == "" || len(recipients) == 0 || strings.ContainsAny(from, "\r\n") { return errors.New("invalid SMTP envelope") }
 for _, to := range recipients { if to == "" || strings.ContainsAny(to, "\r\n") { return errors.New("invalid SMTP recipient") } }
 ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
 defer cancel()
 conn, err := (&net.Dialer{}).DialContext(ctx, "tcp", net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port)))
 if err != nil { return fmt.Errorf("SMTP connection: %w", err) }
 defer conn.Close()
 deadline, _ := ctx.Deadline()
 if err := conn.SetDeadline(deadline); err != nil { return err }
 stop := context.AfterFunc(ctx, func(){ _ = conn.Close() })
 defer stop()
 tlsConfig := &tls.Config{ServerName: cfg.Host, MinVersion: tls.VersionTLS12}
 if cfg.Mode == "implicit" {
  secured := tls.Client(conn, tlsConfig)
  if err := secured.HandshakeContext(ctx); err != nil { return fmt.Errorf("SMTP TLS: %w", err) }
  conn = secured
 }
 client, err := smtp.NewClient(conn, cfg.Host)
 if err != nil { return fmt.Errorf("SMTP greeting: %w", err) }
 defer client.Close()
 if cfg.Mode == "starttls" {
  if ok, _ := client.Extension("STARTTLS"); !ok { return errors.New("SMTP server does not offer STARTTLS") }
  if err := client.StartTLS(tlsConfig); err != nil { return fmt.Errorf("SMTP STARTTLS: %w", err) }
 }
 if cfg.Username != "" {
  if err := client.Auth(smtp.PlainAuth("", cfg.Username, cfg.Password, cfg.Host)); err != nil { return errors.New("SMTP authentication failed") }
 }
 if err := client.Mail(from); err != nil { return errors.New("SMTP sender rejected") }
 for _, to := range recipients { if err := client.Rcpt(to); err != nil { return errors.New("SMTP recipient rejected") } }
 writer, err := client.Data()
 if err != nil { return errors.New("SMTP DATA rejected") }
 if _, err := writer.Write(message); err != nil { return errors.New("SMTP message write failed") }
 if err := writer.Close(); err != nil { return errors.New("SMTP message rejected") }
 // DATA acceptance is the delivery handoff; QUIT failure must not cause duplicate sends.
 _ = client.Quit()
 return nil
}
