package smtptransport

import (
 "crypto/aes"
 "crypto/cipher"
 "crypto/rand"
 "encoding/base64"
 "errors"
 "io"
)

// SealPassword requires a dedicated persistent 32-byte deployment key.
// The scope binds ciphertext to its configuration record.
func SealPassword(key []byte, scope, password string) (string,error) {
 a,err:=passwordCipher(key,scope)
 if err!=nil{return "",err}
 nonce:=make([]byte,a.NonceSize())
 if _,err=io.ReadFull(rand.Reader,nonce);err!=nil{return "",err}
 sealed:=a.Seal(nonce,nonce,[]byte(password),[]byte("nexus:smtp:v1:"+scope))
 return "v1:"+base64.RawStdEncoding.EncodeToString(sealed),nil
}

func OpenPassword(key []byte, scope, value string) (string,error) {
 a,err:=passwordCipher(key,scope)
 if err!=nil{return "",err}
 if len(value)<3 || value[:3]!="v1:" {return "",errors.New("unsupported SMTP secret format")}
 raw,err:=base64.RawStdEncoding.DecodeString(value[3:])
 if err!=nil || len(raw)<a.NonceSize()+a.Overhead(){return "",errors.New("invalid SMTP secret")}
 plain,err:=a.Open(nil,raw[:a.NonceSize()],raw[a.NonceSize():],[]byte("nexus:smtp:v1:"+scope))
 if err!=nil{return "",errors.New("SMTP secret authentication failed")}
 return string(plain),nil
}

func passwordCipher(key []byte,scope string)(cipher.AEAD,error){
 if len(key)!=32 || scope=="" {return nil,errors.New("SMTP secret requires a 32-byte key and nonempty scope")}
 block,err:=aes.NewCipher(key)
 if err!=nil{return nil,err}
 return cipher.NewGCM(block)
}
