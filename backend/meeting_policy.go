package main

import (
 "fmt"
 "time"
)

// nil inherits; zero explicitly means unlimited. Positive values are limits.
// Each dimension resolves independently, so a duration override cannot
// accidentally override the participant limit.
type meetingPolicy struct {
 DurationMinutes *int
 ParticipantCap *int
 ExpiresAt *time.Time
}

func (p meetingPolicy) active(now time.Time) bool {
 return p.ExpiresAt == nil || now.Before(*p.ExpiresAt)
}

func validateMeetingPolicy(p meetingPolicy) error {
 if p.DurationMinutes != nil && (*p.DurationMinutes < 0 || *p.DurationMinutes > 10080) {
  return fmt.Errorf("duration must be 0 (unlimited) or 1–10080 minutes")
 }
 if p.ParticipantCap != nil && (*p.ParticipantCap < 0 || *p.ParticipantCap > 1000) {
  return fmt.Errorf("capacity must be 0 (unlimited) or 1–1000 participants")
 }
 return nil
}

// Groups combine using the strictest finite limit, independently of ordering.
// Workspace defaults apply only when no active group specifies a dimension.
// An active user override takes precedence, including explicit unlimited.
func resolveMeetingPolicy(now time.Time, defaults meetingPolicy, groups []meetingPolicy, user meetingPolicy) (meetingPolicy, error) {
 if err := validateMeetingPolicy(defaults); err != nil { return meetingPolicy{}, err }
 if defaults.DurationMinutes == nil || defaults.ParticipantCap == nil { return meetingPolicy{}, fmt.Errorf("workspace defaults required") }
 if err := validateMeetingPolicy(user); err != nil { return meetingPolicy{}, err }
 var duration, capacity *int
 strictest := func(a,b *int) *int {
  if b == nil { return a }
  if a == nil || (*b > 0 && (*a == 0 || *b < *a)) { return b }
  return a
 }
 for _, g := range groups {
  if err := validateMeetingPolicy(g); err != nil { return meetingPolicy{}, err }
  if !g.active(now) { continue }
  duration = strictest(duration,g.DurationMinutes)
  capacity = strictest(capacity,g.ParticipantCap)
 }
 if duration == nil { duration = defaults.DurationMinutes }
 if capacity == nil { capacity = defaults.ParticipantCap }
 if user.active(now) {
  if user.DurationMinutes != nil { duration = user.DurationMinutes }
  if user.ParticipantCap != nil { capacity = user.ParticipantCap }
 }
 d,c := *duration,*capacity
 return meetingPolicy{DurationMinutes:&d,ParticipantCap:&c},nil
}

// Compute once from the persisted meeting start, never from reconnect time.
func meetingPolicyDeadline(start time.Time, durationMinutes int) *time.Time {
 if durationMinutes <= 0 { return nil }
 deadline := start.Add(time.Duration(durationMinutes)*time.Minute)
 return &deadline
}
