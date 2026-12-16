package main

import "testing"

func TestResumableUploadGeometry(t *testing.T) {
 for _,size:=range []int64{1,resumableChunkBytes,resumableChunkBytes+1,5_000_000_000,resumableMaxBytes}{
  count,err:=resumableChunkCount(size);if err!=nil{t.Fatal(err)}
  var total int64
  for i:=int64(0);i<count;i++{
   offset,length,err:=resumableChunkBounds(size,i)
   if err!=nil||offset!=total||length<=0||length>resumableChunkBytes{t.Fatalf("size=%d index=%d offset=%d length=%d err=%v",size,i,offset,length,err)}
   total+=length
  }
  if total!=size{t.Fatalf("size=%d total=%d",size,total)}
  if _,_,err:=resumableChunkBounds(size,count);err==nil{t.Fatal("accepted extra chunk")}
  if _,_,err:=resumableChunkBounds(size,-1);err==nil{t.Fatal("accepted negative chunk")}
 }
 for _,size:=range []int64{-1,0,resumableMaxBytes+1,1<<62}{if _,err:=resumableChunkCount(size);err==nil{t.Fatalf("accepted invalid size %d",size)}}
}
