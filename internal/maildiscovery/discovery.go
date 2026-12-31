// Package maildiscovery returns review-only mail configuration candidates.
// It never opens a mail connection, authenticates, or changes stored settings.
package maildiscovery

import (
	"context"
	"errors"
	"net"
	"sort"
	"strings"
	"time"
)

const timeout = 4 * time.Second
const protocolLimit = 8

type Resolver interface {
	LookupSRV(context.Context, string, string, string) (string, []*net.SRV, error)
}
type Candidate struct {
	Protocol string `json:"protocol"`
	Host string `json:"host"`
	Port uint16 `json:"port"`
	Security string `json:"security"`
	Source string `json:"source"`
	Authentication string `json:"authentication"`
	Priority uint16 `json:"priority"`
	Weight uint16 `json:"weight"`
	RequiresReview bool `json:"requiresReview"`
}
type Result struct {
	Format int `json:"format"`
	State string `json:"state"`
	Domain string `json:"domain"`
	Candidates []Candidate `json:"candidates"`
	Connected bool `json:"connected"`
	CredentialsSent bool `json:"credentialsSent"`
	Unavailable []string `json:"unavailable"`
	Disabled []string `json:"disabled"`
}

type service struct { label, protocol, security string }
var services = []service{
	{"submissions", "smtp", "tls"},
	{"submission", "smtp", "starttls"},
	{"imaps", "imap", "tls"},
	{"imap", "imap", "starttls"},
}

func hostname(s string) (string, bool) {
	s = strings.ToLower(strings.TrimSuffix(s, "."))
	if len(s) > 253 || net.ParseIP(s) != nil || !strings.Contains(s, ".") { return "", false }
	for _, label := range strings.Split(s, ".") {
		if len(label) == 0 || len(label) > 63 || label[0] == '-' || label[len(label)-1] == '-' { return "", false }
		for _, c := range label {
			if !(c >= 'a' && c <= 'z' || c >= '0' && c <= '9' || c == '-') { return "", false }
		}
	}
	return s, true
}

// Domain accepts either a DNS domain or a simple email address. Only its domain
// is submitted to the resolver; the local part is discarded.
func Domain(input string) (string, error) {
	input = strings.TrimSpace(input)
	if len(input) > 320 || strings.ContainsAny(input, "\r\n\x00") { return "", errors.New("invalid email or DNS domain") }
	if strings.Contains(input, "@") {
		local, domain, _ := strings.Cut(input, "@")
		if len(local) == 0 || len(local) > 64 || strings.ContainsAny(local, " \t<>(),;:\\\"") || strings.Contains(domain, "@") {
			return "", errors.New("invalid email address")
		}
		input = domain
	}
	if d, ok := hostname(input); ok { return d, nil }
	return "", errors.New("invalid DNS domain (ASCII or punycode required)")
}

func provider(d string) []Candidate {
	mk := func(p, h string, n uint16, s, auth string) Candidate {
		return Candidate{p,h,n,s,"documented-provider",auth,0,0,true}
	}
	switch d {
	case "gmail.com", "googlemail.com":
		auth := "oauth-or-provider-app-password"
		return []Candidate{mk("smtp","smtp.gmail.com",465,"tls",auth),mk("smtp","smtp.gmail.com",587,"starttls",auth),mk("imap","imap.gmail.com",993,"tls",auth)}
	case "outlook.com", "hotmail.com", "live.com":
		return []Candidate{mk("smtp","smtp-mail.outlook.com",587,"starttls","oauth-required"),mk("imap","outlook.office365.com",993,"tls","oauth-required")}
	}
	return nil
}
type response struct { index int; records []*net.SRV; err error }

// Discover performs four parallel, bounded SRV lookups. With a nil resolver
// it uses net.DefaultResolver. Candidate results do not attest reachability.
// Disabled SRV services are authoritative; no provider fallback for a disabled service.
func Discover(ctx context.Context, resolver Resolver, input string) (Result, error) {
	d, err := Domain(input)
	if err != nil { return Result{}, err }
	out := Result{Format:1, Domain:d, Candidates:[]Candidate{}, Unavailable:[]string{}, Disabled:[]string{}}
	if resolver == nil { resolver = net.DefaultResolver }
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	ch := make(chan response, len(services))
	for i, svc := range services {
		go func(i int, svc service) {
			_, records, err := resolver.LookupSRV(ctx, svc.label, "tcp", d+".")
			ch <- response{i,records,err}
		}(i, svc)
	}
	results := make(map[int]response)
collect:
	for range services {
		select {
		case r := <-ch:
			results[r.index] = r
		case <-ctx.Done():
			break collect
		}
	}
	for i, svc := range services {
		r, ok := results[i]
		name := "_"+svc.label+"._tcp"
		if !ok { out.Unavailable = append(out.Unavailable,name); continue }
		if r.err != nil {
			var dns *net.DNSError
			if !(errors.As(r.err,&dns) && dns.IsNotFound) {
				out.Unavailable = append(out.Unavailable,name)
			}
			continue
		}
		disabled := false
		for _, record := range r.records { if record != nil && record.Target == "." { disabled = true; break } }
		if disabled { out.Disabled = append(out.Disabled,name); continue }
		for _, record := range r.records {
			if record == nil || record.Port == 0 || (svc.protocol == "smtp" && record.Port == 25) { continue }
			host, valid := hostname(record.Target)
			if !valid { continue }
			out.Candidates = append(out.Candidates,Candidate{svc.protocol,host,record.Port,svc.security,"dns-srv","unknown",record.Priority,record.Weight,true})
		}
	}
	for _, candidate := range provider(d) {
		disabled, found := false, false
		for i, svc := range services {
			if svc.protocol != candidate.Protocol || svc.security != candidate.Security { continue }
			for _, name := range out.Disabled { if name == "_"+services[i].label+"._tcp" { disabled = true } }
		}
		for i, existing := range out.Candidates {
			if existing.Protocol == candidate.Protocol && existing.Security == candidate.Security {
				found = true
				if existing.Host == candidate.Host && existing.Port == candidate.Port { out.Candidates[i].Authentication = candidate.Authentication }
			}
		}
		if !disabled && !found {
			out.Candidates = append(out.Candidates,candidate)
		}
	}
	sort.Slice(out.Candidates,func(i,j int)bool{
		a,b:=out.Candidates[i],out.Candidates[j]
		if a.Protocol != b.Protocol { return a.Protocol < b.Protocol }
		if a.Source != b.Source { return a.Source == "dns-srv" }
		if a.Priority != b.Priority { return a.Priority < b.Priority }
		if a.Security != b.Security { return a.Security == "tls" }
		if a.Weight != b.Weight { return a.Weight > b.Weight }
		if a.Host != b.Host { return a.Host < b.Host }
		return a.Port < b.Port
	})
	seen := map[Endpoint]bool{}
	counts := map[string]int{}
	candidates := make([]Candidate,0,len(out.Candidates))
	for _, c := range out.Candidates {
		key := Endpoint{c.Protocol,c.Host,c.Port,c.Security}
		if seen[key] || counts[c.Protocol] >= protocolLimit { continue }
		seen[key] = true
		counts[c.Protocol]++
		candidates = append(candidates,c)
	}
	out.Candidates = candidates
	out.State = "not-found"
	if len(out.Unavailable) > 0 { out.State = "unavailable" }
	if len(out.Candidates) > 0 { out.State = "candidates" }
	return out,nil
}

// Endpoint holds only routing data; no credentials may be supplied to discovery.
type Endpoint struct { Protocol, Host string; Port uint16; Security string }

// SameCredentialBinding permits reuse of a saved secret only for the same
// reviewed endpoint and case-sensitive username; changes require explicit reentry.
// An unverified/empty endpoint is never a valid binding.
func SameCredentialBinding(old, next Endpoint, oldUsername, newUsername string) bool {
	a, aOK := hostname(old.Host)
	b, bOK := hostname(next.Host)
	return aOK && bOK && a==b && old.Port>0 && old.Port==next.Port &&
		(old.Protocol=="smtp" || old.Protocol=="imap") && old.Protocol==next.Protocol &&
		!(old.Protocol=="smtp" && old.Port==25) &&
		(old.Security=="tls" || old.Security=="starttls") && old.Security==next.Security &&
		oldUsername!="" && oldUsername==newUsername
}
