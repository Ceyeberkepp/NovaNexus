package main
import ("fmt";"strings";"testing";"unicode/utf8")

func TestPresentationPreview(t *testing.T){
 entries:=map[string]string{
  "ppt/presentation.xml":`<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId id="256" r:id="rId2"/><p:sldId id="257" r:id="rId1"/></p:sldIdLst></p:presentation>`,
  "ppt/_rels/presentation.xml.rels":`<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="/ppt/slides/slide2.xml"/></Relationships>`,
  "ppt/slides/slide1.xml":`<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>Second</a:t></a:r></a:p></p:sld>`,
  "ppt/slides/slide2.xml":`<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:r><a:t>First &amp; </a:t></a:r><a:r><a:t>safe</a:t></a:r></a:p><t>Excluded</t></p:sld>`,
 }
 p,e:=buildDocumentPreview("deck.pptx",previewFixture(t,entries))
 if e!=nil||len(p.Rows)!=3||p.Rows[1][1]!="First & safe\n"||p.Rows[2][1]!="Second\n"||p.Truncated{t.Fatalf("presentation order: %#v %v",p,e)}
 entries["ppt/_rels/presentation.xml.rels"]=strings.Replace(entries["ppt/_rels/presentation.xml.rels"],"Target=\"/ppt/slides/slide2.xml\"","TargetMode=\"External\" Target=\"https://example.invalid/slide2.xml\"",1)
 if _,e=buildDocumentPreview("deck.pptx",previewFixture(t,entries));e==nil{t.Fatal("external presentation relationship accepted")}
}

func TestPresentationTextLimit(t *testing.T){
 payload:=[]byte("<a:p xmlns:a=\"http://schemas.openxmlformats.org/drawingml/2006/main\"><a:t>"+strings.Repeat("€",10)+"</a:t></a:p>")
 text,clipped,e:=previewSlideText(payload,11)
 if e!=nil||!clipped||len(text)>11||!utf8.ValidString(text){t.Fatalf("preview bound: %q %v %v",text,clipped,e)}
}

func TestPresentationSlideCount(t *testing.T){
 entries:=map[string]string{}
 slides,rels:="",""
 for i:=1;i<=21;i++{
  slides+=fmt.Sprintf(`<p:sldId id="%d" r:id="rId%d"/>`,256+i,i)
  rels+=fmt.Sprintf(`<Relationship Id="rId%d" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide%d.xml"/>`,i,i)
  entries[fmt.Sprintf("ppt/slides/slide%d.xml",i)]=`<a:p xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>Text</a:t></a:p>`
 }
 entries["ppt/presentation.xml"]=`<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst>`+slides+`</p:sldIdLst></p:presentation>`
 entries["ppt/_rels/presentation.xml.rels"]="<Relationships>"+rels+"</Relationships>"
 p,e:=buildDocumentPreview("deck.pptx",previewFixture(t,entries));if e!=nil||!p.Truncated||len(p.Rows)!=21{t.Fatalf("slide limit: %#v %v",p,e)}
}
