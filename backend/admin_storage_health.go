package main

import (
 "net/http"
 "os"
 "strconv"
)

// Logical database reservations, not physical disk usage or NAS connectivity.
func (s *Server) adminStorageHealthAPI(w http.ResponseWriter,r *http.Request){
 if _,ok:=s.administrator(w,r);!ok{return}
 if r.Method!=http.MethodGet{fail(w,405,"Method not allowed");return}
 var completed,pending,expired,completedBytes,pendingBytes,expiredBytes int64
 err:=s.db.QueryRow(r.Context(),`SELECT
  count(*) FILTER (WHERE completed_message_id IS NOT NULL),
  count(*) FILTER (WHERE completed_message_id IS NULL AND expires_at>NOW()),
  count(*) FILTER (WHERE completed_message_id IS NULL AND expires_at<=NOW()),
  COALESCE(sum(total_bytes) FILTER (WHERE completed_message_id IS NOT NULL),0)::bigint,
  COALESCE(sum(total_bytes) FILTER (WHERE completed_message_id IS NULL AND expires_at>NOW()),0)::bigint,
  COALESCE(sum(total_bytes) FILTER (WHERE completed_message_id IS NULL AND expires_at<=NOW()),0)::bigint
  FROM attachment_uploads`).Scan(&completed,&pending,&expired,&completedBytes,&pendingBytes,&expiredBytes)
 if err!=nil{fail(w,503,"Transfer storage health unavailable");return}
 quota,err:=strconv.ParseInt(os.Getenv("NEXUS_RESUMABLE_QUOTA_BYTES"),10,64)
 configured:=err==nil&&quota>0
 var quotaBytes,remaining any
 if configured{
  quotaBytes=strconv.FormatInt(quota,10)
  left:=quota
  if completedBytes>=left{left=0}else{left-=completedBytes}
  if pendingBytes>=left{left=0}else{left-=pendingBytes}
  remaining=strconv.FormatInt(left,10)
 }
 respond(w,200,map[string]any{
  "enabled":resumableUploadsEnabled()&&configured,
  "quotaBytes":quotaBytes,"availableAfterCleanupBytes":remaining,
  "completedCount":completed,"pendingCount":pending,"expiredCount":expired,
  "completedBytes":strconv.FormatInt(completedBytes,10),
  "pendingBytes":strconv.FormatInt(pendingBytes,10),
  "expiredBytes":strconv.FormatInt(expiredBytes,10),
 })
}
