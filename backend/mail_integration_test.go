package main

import "testing"

func TestMailRequestDigestBindsSchedulingPayload(t *testing.T) {
 c:=mailCreateRequest{RequestID:"one",Title:"Meeting",Date:"2026-12-23",Time:"10:00",Email:"Example@local.invalid",Duration:30}
 h:=mailRequestDigest(c)
 same:=c;same.RequestID="two";same.Title=" Meeting ";same.Email=" example@local.invalid "
 if mailRequestDigest(same)!=h {t.Fatal("equivalent request hash changed")}
 for _,other:=range []mailCreateRequest{
  {Title:"Other",Date:c.Date,Time:c.Time,Email:c.Email,Duration:c.Duration},
  {Title:c.Title,Date:"2026-12-24",Time:c.Time,Email:c.Email,Duration:c.Duration},
  {Title:c.Title,Date:c.Date,Time:"10:30",Email:c.Email,Duration:c.Duration},
  {Title:c.Title,Date:c.Date,Time:c.Time,Email:"other@local.invalid",Duration:c.Duration},
  {Title:c.Title,Date:c.Date,Time:c.Time,Email:c.Email,Duration:60},
 } {if mailRequestDigest(other)==h {t.Fatal("different scheduling payload accepted as same")}}
}
