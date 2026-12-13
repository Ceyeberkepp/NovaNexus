package main
import "testing"
func TestCalendarRSVPStatus(t *testing.T){for _,v:=range []string{"accepted","declined","tentative"}{if !validCalendarRSVP(v){t.Error(v)}};for _,v:=range []string{"pending","","admin","Accepted"}{if validCalendarRSVP(v){t.Error(v)}}}
