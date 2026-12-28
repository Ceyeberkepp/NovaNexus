package main

import "testing"

func TestWorkspaceAppURL(t *testing.T){
 for _,s:=range []string{"https://docs.example.test/","https://example.test:8443/path?q=1#section"}{
  if _,ok:=safeWorkspaceAppURL(s);!ok{t.Errorf("valid HTTPS URL rejected: %s",s)}
 }
 for _,s:=range []string{"","http://example.test","javascript:alert(1)","https://user:secret@example.test","https://","//example.test","https://example.test\\@other.test","https://example.test\n/path"}{
  if _,ok:=safeWorkspaceAppURL(s);ok{t.Errorf("unsafe URL accepted: %q",s)}
 }
}
func TestExternalWorkspaceAppID(t *testing.T){
 if id,ok:=externalWorkspaceAppID("external:42");!ok||id!=42{t.Fatal("canonical external ID rejected")}
 for _,s:=range []string{"external:0","external:-1","external:01","external:+1","external:abc","chat"}{
  if _,ok:=externalWorkspaceAppID(s);ok{t.Errorf("invalid external ID accepted: %q",s)}
 }
}

func TestWorkspaceAppApprovalDigest(t *testing.T){
 a:=workspaceApp{Key:"external:1",Name:"Portal",Description:"Docs",Publisher:"Org",URL:"https://example.test/"}
 digest:=workspaceAppApprovalDigest(a)
 if len(digest)!=64||digest!=workspaceAppApprovalDigest(a){t.Fatal("unstable digest")}
 variants:=[]workspaceApp{a,a,a,a,a}
 variants[0].Key="external:2";variants[1].Name="Changed";variants[2].Description="Changed";variants[3].Publisher="Changed";variants[4].URL="https://other.example.test/"
 for _,v:=range variants{if workspaceAppApprovalDigest(v)==digest{t.Fatal("reviewed metadata changed without changing digest")}}
}
