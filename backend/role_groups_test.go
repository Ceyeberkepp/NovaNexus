package main

import "testing"

func TestWorkspaceRolesAndOwner(t *testing.T) {
 for _,role:=range []string{"Admin","Regular","Manager","Team Lead"} {
  if !validWorkspaceRole(role){t.Errorf("expected valid role %q",role)}
 }
 for _,role:=range []string{"","admin","Owner","SuperAdmin","Manager "} {
  if validWorkspaceRole(role){t.Errorf("unexpected role %q",role)}
 }
 if !isOwnerEmail("ADMIN@LOCAL.INVALID")||isOwnerEmail("admin@other.invalid") {
  t.Fatal("owner matching must be exact and case insensitive")
 }
}
