package main
import "testing"
func TestNormalizeCalendarAttendees(t *testing.T){
 got,ok:=normalizeCalendarAttendees([]string{" Alice@example.com ","alice@example.com","bob@example.org"})
 if !ok||len(got)!=2||got[0]!="Alice@example.com"{t.Fatalf("unexpected result %v %v",got,ok)}
 for _,value:=range []string{"","not-email","Person <x@example.org>","x@example.org\r\nBcc: y@example.org"}{if _,ok:=normalizeCalendarAttendees([]string{value});ok{t.Errorf("accepted %q",value)}}
 if _,ok:=normalizeCalendarAttendees(make([]string,101));ok{t.Fatal("accepted excessive list")}
 if got,ok:=normalizeCalendarAttendees(nil);!ok||got==nil||len(got)!=0{t.Fatal("explicit empty list must be valid")}
}
