package main

import "testing"

func TestCalendarRoomPath(t *testing.T){for _,room:=range []string{"","123","https://example.com","123456789","abcdefgh"}{if calendarRoomPath(room)!=""{t.Errorf("accepted invalid room %q",room)}};if calendarRoomPath("12345678")!="/12345678"{t.Fatal("valid room path rejected")}}
