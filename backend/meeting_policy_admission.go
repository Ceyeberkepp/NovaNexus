package main

import (
 "errors"
 "time"
)

var (
 errMeetingExpired = errors.New("meeting time limit reached")
 errMeetingFull = errors.New("meeting participant limit reached")
)

// Admission uses the host's persisted deadline and effective capacity.
// The caller must serialize admission and reserve a seat atomically.
// existingMember must be determined by authenticated membership, not client input.
func checkMeetingAdmission(now time.Time, deadline *time.Time, capacity, occupied int, existingMember bool) error {
 if capacity < 0 || capacity > 1000 || occupied < 0 {
  return errors.New("invalid meeting admission state")
 }
 if deadline != nil && !now.Before(*deadline) {
  return errMeetingExpired
 }
 if !existingMember && capacity > 0 && occupied >= capacity {
  return errMeetingFull
 }
 return nil
}
