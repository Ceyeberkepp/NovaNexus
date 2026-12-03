package main

import (
 "context"
 "errors"
 "time"

 "github.com/jackc/pgx/v5"
)

// Use a transaction supplied by the admission caller so policy resolution and
// room snapshot persistence can share the same transaction.
func loadHostMeetingPolicy(ctx context.Context, tx pgx.Tx, hostID int64, now time.Time, defaults meetingPolicy) (meetingPolicy, error) {
 rows, err := tx.Query(ctx, `SELECT p.duration_minutes,p.participant_cap,p.expires_at
 FROM group_meeting_policies p JOIN group_members m ON m.group_id=p.group_id
 WHERE m.user_id=$1`, hostID)
 if err != nil { return meetingPolicy{}, err }
 defer rows.Close()
 var groups []meetingPolicy
 for rows.Next() {
  var p meetingPolicy
  if err := rows.Scan(&p.DurationMinutes,&p.ParticipantCap,&p.ExpiresAt); err != nil { return meetingPolicy{},err }
  groups=append(groups,p)
 }
 if err := rows.Err(); err != nil { return meetingPolicy{},err }
 rows.Close()
 var user meetingPolicy
 err=tx.QueryRow(ctx,`SELECT duration_minutes,participant_cap,expires_at
 FROM user_meeting_policies WHERE user_id=$1`,hostID).Scan(&user.DurationMinutes,&user.ParticipantCap,&user.ExpiresAt)
 if err != nil && !errors.Is(err,pgx.ErrNoRows) { return meetingPolicy{},err }
 return resolveMeetingPolicy(now,defaults,groups,user)
}
