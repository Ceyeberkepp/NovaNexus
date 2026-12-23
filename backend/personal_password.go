package main

import (
 "crypto/aes"
 "crypto/cipher"
 "crypto/hmac"
 "crypto/rand"
 "crypto/sha256"
 "encoding/base64"
 "errors"
 "fmt"
 "math/big"
 "os"
)

func randomPersonalPassword()(string,error){
 const alphabet="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"
 out:=make([]byte,12)
 for i:=range out{n,e:=rand.Int(rand.Reader,big.NewInt(int64(len(alphabet))));if e!=nil{return "",e};out[i]=alphabet[n.Int64()]}
 return string(out),nil
}
func personalPasswordCipher()(cipher.AEAD,error){
 secret:=os.Getenv("NOVANEXUS_PERSONAL_PASSWORD_KEY")
 if secret==""{secret=os.Getenv("LIVEKIT_API_SECRET")}
 if len(secret)<32{return nil,errors.New("personal password encryption key unavailable")}
 mac:=hmac.New(sha256.New,[]byte(secret));mac.Write([]byte("novanexus/personal-meeting-password/v1"))
 block,e:=aes.NewCipher(mac.Sum(nil));if e!=nil{return nil,e};return cipher.NewGCM(block)
}
func personalPasswordAAD(room string,owner int64)[]byte{return []byte(fmt.Sprintf("personal:v1:%d:%s",owner,room))}
func sealPersonalPassword(room string,owner int64,password string)(string,error){
 a,e:=personalPasswordCipher();if e!=nil{return "",e};nonce:=make([]byte,a.NonceSize());if _,e=rand.Read(nonce);e!=nil{return "",e}
 return base64.RawStdEncoding.EncodeToString(a.Seal(nonce,nonce,[]byte(password),personalPasswordAAD(room,owner))),nil
}
func openPersonalPassword(room string,owner int64,stored string)(string,error){
 a,e:=personalPasswordCipher();if e!=nil{return "",e};raw,e:=base64.RawStdEncoding.DecodeString(stored);if e!=nil||len(raw)<a.NonceSize(){return "",errors.New("invalid password ciphertext")}
 plain,e:=a.Open(nil,raw[:a.NonceSize()],raw[a.NonceSize():],personalPasswordAAD(room,owner));return string(plain),e
}
