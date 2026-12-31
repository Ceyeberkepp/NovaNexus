package maildiscovery

import (
	"context"
	"errors"
	"net"
	"sync"
	"testing"
)

type fakeResolver struct {
	mu sync.Mutex
	calls []string
	rows map[string][]*net.SRV
	errs map[string]error
}
func (r *fakeResolver) LookupSRV(_ context.Context, service, proto, name string)(string,[]*net.SRV,error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.calls = append(r.calls,service+"/"+proto+"/"+name)
	return "",r.rows[service],r.errs[service]
}
func TestDiscoveryOnlyQueriesDomain(t *testing.T) {
	r := &fakeResolver{rows:map[string][]*net.SRV{
		"submission":{{Target:"MAIL.Example.org.",Port:587,Priority:10},{Target:"mail.example.org.",Port:587,Priority:20},{Target:"unsafe.example.org.",Port:25},{Target:"127.0.0.1.",Port:587}},
		"imaps":{{Target:"in.example.org.",Port:993}},
		"imap":{{Target:"."}},
	},errs:map[string]error{"submissions":errors.New("temporary failure")}}
	out,err:=Discover(context.Background(),r,"Person+tag@EXAMPLE.ORG")
	if err!=nil || out.Format!=1 || out.Domain!="example.org" || out.State!="candidates" || out.Connected || out.CredentialsSent { t.Fatalf("unexpected response: %+v %v",out,err) }
	if len(r.calls)!=4 { t.Fatalf("unexpected calls %v",r.calls) }
	for _,call:=range r.calls { if call[len(call)-len("/tcp/example.org."):]!="/tcp/example.org." { t.Fatalf("unexpected DNS name %q",call) } }
	if len(out.Candidates)!=2 || out.Candidates[0].Host!="in.example.org" || out.Candidates[1].Host!="mail.example.org" || out.Candidates[1].Priority!=10 || !out.Candidates[1].RequiresReview { t.Fatalf("unexpected candidates %+v",out.Candidates) }
	if len(out.Unavailable)!=1 || out.Unavailable[0]!="_submissions._tcp" || len(out.Disabled)!=1 || out.Disabled[0]!="_imap._tcp" { t.Fatalf("unexpected service state %+v",out) }
}
func TestNoGuessingAndValidation(t *testing.T) {
	for _,input:=range []string{"https://mail.example.org","127.0.0.1","user@@example.org","<user@example.org>","user@bad..domain","user@domain.org:587"} {
		r:= &fakeResolver{}
		if _,err:=Discover(context.Background(),r,input);err==nil || len(r.calls)!=0 { t.Errorf("accepted invalid input %q",input) }
	}
	for _,d:=range []string{"example.org","gmail.com.example.org","tenant.outlook.com"} {
		out,err:=Discover(context.Background(),&fakeResolver{},d)
		if err!=nil || out.State!="not-found" || len(out.Candidates)!=0 { t.Errorf("guessed endpoints %+v %v",out,err) }
	}
}
func TestDocumentedProviderAndDisabledService(t *testing.T) {
	r:= &fakeResolver{rows:map[string][]*net.SRV{"submission":{{Target:"."}}}}
	out,err:=Discover(context.Background(),r,"person@gmail.com")
	if err!=nil || len(out.Candidates)!=2 { t.Fatalf("unexpected candidates %+v %v",out,err) }
	for _,c:=range out.Candidates { if c.Source!="documented-provider" || c.Authentication!="oauth-or-provider-app-password" || c.Security!="tls" { t.Fatalf("unexpected profile %+v",c) } }
	out,err=Discover(context.Background(),&fakeResolver{},"person@outlook.com")
	if err!=nil || len(out.Candidates)!=2 || out.Candidates[1].Host!="smtp-mail.outlook.com" || out.Candidates[1].Authentication!="oauth-required" { t.Fatalf("unexpected Outlook profile %+v %v",out,err) }
}
func TestUnavailableIsNotAbsence(t *testing.T) {
	out,err:=Discover(context.Background(),&fakeResolver{errs:map[string]error{"imap":&net.DNSError{IsNotFound:true},"imaps":errors.New("timeout")}},"example.org")
	if err!=nil || out.State!="unavailable" || len(out.Unavailable)!=1 || out.Unavailable[0]!="_imaps._tcp" { t.Fatalf("unexpected result %+v %v",out,err) }
}
func TestCredentialBinding(t *testing.T) {
	old:=Endpoint{"smtp","Mail.Example.org.",587,"starttls"}
	if !SameCredentialBinding(old,Endpoint{"smtp","mail.example.org",587,"starttls"},"Alice","Alice") { t.Fatal("same canonical endpoint rejected") }
	for _,candidate:=range []Endpoint{{"smtp","other.example.org",587,"starttls"},{"smtp","mail.example.org",465,"starttls"},{"smtp","mail.example.org",587,"tls"},{"imap","mail.example.org",587,"starttls"}} {
		if SameCredentialBinding(old,candidate,"Alice","Alice") { t.Fatalf("secret reuse allowed for changed endpoint %+v",candidate) }
	}
	if SameCredentialBinding(old,old,"Alice","alice") || SameCredentialBinding(old,old,"","") { t.Fatal("secret reuse allowed for changed/empty user") }
}
