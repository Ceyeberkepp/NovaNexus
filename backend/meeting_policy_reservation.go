package main

import (
 "context"
 "errors"
 "time"

 "github.com/jackc/pgx/v5"
)

// Run inside a READ COMMITTED transaction. All reservation writers must
// acquire the room lock first. Identity must be authenticated by the caller.
func reserveMeetingSeat(ctx context.Context, tx pgx.Tx, room, identity string, now time.Time) error {
 if identity == "" { return errors.New("missing authenticated meeting identity") }
 var closed bool
 var deadline *time.Time
 var capacity int
 if err := tx.QueryRow(ctx, `SELECT closed,policy_deadline,COALESCE(policy_participant_cap,0)
 FROM meeting_rooms WHERE room=$1 FOR UPDATE`, room).Scan(&closed,&deadline,&capacity); err != nil { return err }
 if closed { return errMeetingExpired }
 var occupied int
 var existing bool
 if err := tx.QueryRow(ctx, `SELECT count(*),COALESCE(bool_or(identity=$2),false)
 FROM meeting_policy_reservations WHERE room=$1`,room,identity).Scan(&occupied,&existing); err != nil { return err }
 if err := checkMeetingAdmission(now,deadline,capacity,occupied,existing); err != nil { return err }
 _,err := tx.Exec(ctx,`INSERT INTO meeting_policy_reservations(room,identity)
 VALUES($1,$2) ON CONFLICT(room,identity) DO NOTHING`,room,identity)
 return err
}

// Release only after the authenticated participant has actually departed.
// Callers must handle stale disconnect events before invoking this function.
func releaseMeetingSeat(ctx context.Context, tx pgx.Tx, room, identity string) error {
 var locked string
 if err := tx.QueryRow(ctx,`SELECT room FROM meeting_rooms WHERE room=$1 FOR UPDATE`,room).Scan(&locked); err != nil { return err }
 _,err := tx.Exec(ctx,`DELETE FROM meeting_policy_reservations WHERE room=$1 AND identity=$2`,room,identity)
 return err
}

const meetingPolicyReservationSchema = `CREATE TABLE IF NOT EXISTS meeting_policy_reservations (
 room VARCHAR(8) NOT NULL REFERENCES meeting_rooms(room) ON DELETE CASCADE,
 identity TEXT NOT NULL CHECK(identity <> ''),
 PRIMARY KEY(room,identity)
)`
