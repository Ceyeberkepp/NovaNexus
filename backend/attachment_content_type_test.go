package main

import "testing"

func TestAttachmentContentType(t *testing.T) {
 for _,tc:=range []struct{method,path,header string;want bool}{
 {"POST","/api/messages/attachment","multipart/form-data; boundary=abc",true},
 {"POST","/api/messages/attachment","multipart/form-data",false},
 {"POST","/api/messages/attachment","application/json",false},
 {"POST","/api/messages","multipart/form-data; boundary=abc",false},
 {"POST","/api/admin/settings","multipart/form-data; boundary=abc",false},
 {"POST","/api/messages","application/json",true},
 {"POST","/api/messages","application/json; charset=utf-8",true},
 {"PUT","/api/messages/attachment","multipart/form-data; boundary=abc",false},
 }{
 if got:=validAPIContentType(tc.method,tc.path,tc.header);got!=tc.want{t.Errorf("%s %s %s: got %v want %v",tc.method,tc.path,tc.header,got,tc.want)}
 }
}
