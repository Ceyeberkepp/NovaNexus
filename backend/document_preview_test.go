package main

import("archive/zip";"bytes";"strings";"testing")
func previewFixture(t *testing.T, entries map[string]string)[]byte{
 t.Helper();var b bytes.Buffer;z:=zip.NewWriter(&b);for name,value:=range entries{w,e:=z.Create(name);if e!=nil{t.Fatal(e)};if _,e=w.Write([]byte(value));e!=nil{t.Fatal(e)}};if e:=z.Close();e!=nil{t.Fatal(e)};return b.Bytes()
}
func TestDocumentPreview(t *testing.T){
 p,e:=buildDocumentPreview("file.docx",previewFixture(t,map[string]string{"word/document.xml":"<document><p><r><t>Hello &amp; welcome</t></r></p></document>"}));if e!=nil||p.Text!="Hello & welcome\n"{t.Fatalf("Word preview: %#v %v",p,e)}
 p,e=buildDocumentPreview("book.xlsx",previewFixture(t,map[string]string{"xl/worksheets/sheet1.xml":"<worksheet><sheetData><row><c r=\"B2\" t=\"s\"><v>0</v></c><c r=\"D2\"><v>42</v></c></row></sheetData></worksheet>","xl/sharedStrings.xml":"<sst><si><t>Revenue</t></si></sst>"}));if e!=nil||len(p.Rows)!=3||p.Rows[1][0]!="B2"||p.Rows[1][1]!="Revenue"||p.Rows[2][1]!="42"{t.Fatalf("Excel preview: %#v %v",p,e)}
 p,e=buildDocumentPreview("book.csv",[]byte("Name,Value\n\"A,B\",42\n"));if e!=nil||len(p.Rows)!=2||p.Rows[1][0]!="A,B"{t.Fatalf("CSV preview: %#v %v",p,e)}
 p,e=buildDocumentPreview("text.txt",[]byte(strings.Repeat("a",previewTextLimit+1)));if e!=nil||!p.Truncated||len(p.Text)!=previewTextLimit{t.Fatal("text limit not applied")}
 for _,name:=range []string{"bad.docx","bad.xlsx","bad.pdf","bad.html"}{if _,e=buildDocumentPreview(name,[]byte("not a supported document"));e==nil{t.Fatalf("accepted %s",name)}}
 if _,e=buildDocumentPreview("binary.txt",[]byte{0,1,2});e==nil{t.Fatal("binary text accepted")}
 if _,e=buildDocumentPreview("huge.docx",previewFixture(t,map[string]string{"word/document.xml":strings.Repeat("x",previewXMLLimit+1)}));e==nil{t.Fatal("oversize expanded entry accepted")}
}
