package main

import "testing"

func TestCalendarType(t *testing.T){for _,kind:=range []string{"work","personal","external","channel","webinar","townhall","appointment","live"}{if !validCalendarType(kind){t.Errorf("rejected %s",kind)}};for _,kind:=range []string{"","unknown","WEBINAR","admin"}{if validCalendarType(kind){t.Errorf("accepted %s",kind)}}}
