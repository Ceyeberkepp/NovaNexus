package main

import (
 "crypto/sha256"
 "encoding/hex"
 "testing"
)

func TestUploadChunkValidation(t *testing.T){
 data:=[]byte("nexus attachment")
 sum:=sha256.Sum256(data)
 digest:=hex.EncodeToString(sum[:])
 if _,ok:=validateUploadChunk(data,int64(len(data)),digest);!ok{t.Fatal("valid chunk rejected")}
 if _,ok:=validateUploadChunk(data,int64(len(data))+1,digest);ok{t.Fatal("wrong length accepted")}
 if _,ok:=validateUploadChunk([]byte("corrupted bytes"),int64(len(data)),digest);ok{t.Fatal("corrupted chunk accepted")}
 if _,ok:=validateUploadChunk(data,int64(len(data)),"bad");ok{t.Fatal("invalid digest accepted")}
}

func TestAttachmentByteRanges(t *testing.T){
 const size int64=45000000000
 for _,tc:=range []struct{header string;start,end int64;partial bool}{
  {"",0,size-1,false},
  {"bytes=0-0",0,0,true},
  {"bytes=4294967296-4294967399",4294967296,4294967399,true},
  {"bytes=44999999999-",size-1,size-1,true},
  {"bytes=-1024",size-1024,size-1,true},
  {"bytes=44999999999-99999999999",size-1,size-1,true},
 }{
  start,end,partial,err:=attachmentByteRange(tc.header,size)
  if err!=nil||start!=tc.start||end!=tc.end||partial!=tc.partial{t.Fatalf("%q returned %d %d %v %v",tc.header,start,end,partial,err)}
 }
 for _,header:=range []string{"bytes=45000000000-","bytes=3-2","bytes=-0","bytes=0-1,4-5","items=0-1","bytes=-","bytes=999999999999999999999999-"}{
  if _,_,_,err:=attachmentByteRange(header,size);err==nil{t.Fatalf("accepted invalid range %q",header)}
 }
}
