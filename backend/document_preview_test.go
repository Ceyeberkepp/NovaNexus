package main

import("archive/zip";"bytes";"strings";"testing";"net/http/httptest";"unicode/utf8")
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

func TestDocumentPreviewBoundaries(t *testing.T){
 p,e:=buildDocumentPreview("exact.csv",[]byte(strings.Repeat("one,two\n",100)));if e!=nil||p.Truncated||len(p.Rows)!=100{t.Fatalf("exact CSV boundary: %#v %v",p,e)}
 p,e=buildDocumentPreview("extra.csv",[]byte(strings.Repeat("one,two\n",101)));if e!=nil||!p.Truncated||len(p.Rows)!=100{t.Fatalf("CSV extra row: %#v %v",p,e)}
 p,e=buildDocumentPreview("rich.xlsx",previewFixture(t,map[string]string{"xl/worksheets/sheet1.xml":"<worksheet><row><c r=\"A1\" t=\"inlineStr\"><is><r><t>one </t></r><r><t>two</t></r></is></c><c r=\"B1\" t=\"s\"><v>0</v></c></row></worksheet>","xl/sharedStrings.xml":"<sst><si><r><t>"+strings.Repeat("€",1200)+"</t></r></si></sst>"}))
 if e!=nil||len(p.Rows)!=3||p.Rows[1][1]!="one two"||!p.Truncated||len(p.Rows[2][1])>2048||!utf8.ValidString(p.Rows[2][1]){t.Fatalf("rich cell handling: %#v %v",p,e)}
}
func TestDocumentPreviewPrivateResponse(t *testing.T){
 for _,f:=range []struct{name string;code int}{{"a.txt",200},{"a.pdf",422}}{
  w:=httptest.NewRecorder();serveDocumentPreview(w,f.name,[]byte("fixture"))
  if w.Code!=f.code||w.Header().Get("Cache-Control")!="private, no-store"||w.Header().Get("X-Content-Type-Options")!="nosniff"{t.Fatalf("response %s: %d %#v",f.name,w.Code,w.Header())}
 }
}

func TestDocumentWorksheetNavigation(t *testing.T){
 entries:=map[string]string{
  "xl/workbook.xml":`<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Revenue" r:id="rId2"/><sheet name="Costs" r:id="rId1"/></sheets></workbook>`,
  "xl/_rels/workbook.xml.rels":`<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/sheet2.xml"/></Relationships>`,
  "xl/worksheets/sheet1.xml":`<worksheet><row><c r="A1"><v>20</v></c></row></worksheet>`,
  "xl/worksheets/sheet2.xml":`<worksheet><row><c r="B2"><v>40</v></c></row></worksheet>`,
 }
 data:=previewFixture(t,entries)
 first,e:=buildDocumentPreviewSheet("book.xlsx",data,0);if e!=nil||first.Sheet!="Revenue"||first.SheetIndex!=0||len(first.Sheets)!=2||first.Rows[1][1]!="40"{t.Fatalf("workbook order: %#v %v",first,e)}
 second,e:=buildDocumentPreviewSheet("book.xlsx",data,1);if e!=nil||second.Sheet!="Costs"||second.SheetIndex!=1||second.Rows[1][1]!="20"{t.Fatalf("selected sheet: %#v %v",second,e)}
 if _,e=buildDocumentPreviewSheet("book.xlsx",data,2);e==nil{t.Fatal("invalid sheet index accepted")}
 if _,e=buildDocumentPreviewSheet("plain.txt",[]byte("text"),1);e==nil{t.Fatal("sheet index accepted for text")}
 entries["xl/_rels/workbook.xml.rels"]=`<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" TargetMode="External" Target="https://example.invalid/sheet.xml"/></Relationships>`
 if _,e=buildDocumentPreview("book.xlsx",previewFixture(t,entries));e==nil{t.Fatal("external relationship accepted")}
}
