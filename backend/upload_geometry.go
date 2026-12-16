package main

import "fmt"

const resumableMaxBytes int64 = 45 * 1000 * 1000 * 1000
const resumableChunkBytes int64 = 8 * 1024 * 1024

// The declared size determines every chunk boundary. A client cannot create
// sparse uploads or smuggle extra bytes by changing the final chunk size.
func resumableChunkCount(size int64) (int64,error) {
 if size<=0 || size>resumableMaxBytes {return 0,fmt.Errorf("file size outside supported range")}
 return (size-1)/resumableChunkBytes+1,nil
}

func resumableChunkBounds(size,index int64) (offset,length int64,err error) {
 count,e:=resumableChunkCount(size)
 if e!=nil{return 0,0,e}
 if index<0||index>=count{return 0,0,fmt.Errorf("invalid chunk index")}
 offset=index*resumableChunkBytes
 length=resumableChunkBytes
 if remaining:=size-offset;remaining<length{length=remaining}
 return offset,length,nil
}
