package main

import (
 "archive/zip"
 "bytes"
 "encoding/xml"
 "io"
 "path"
 "regexp"
 "strconv"
 "strings"
 "unicode/utf8"
)

const previewSlideLimit=20
const previewPresentationXMLLimit=8<<20
var slidePartPattern=regexp.MustCompile("^ppt/slides/slide[0-9]+[.]xml$")

// Read only the text of local slide parts in presentation order. No embedded
// objects, external relationships, scripts, images, or presentation rendering.
func previewPresentation(z *zip.Reader)(documentPreview,error){
 raw,e:=previewXML(z,"ppt/presentation.xml");if e!=nil{return documentPreview{},e}
 relXML,e:=previewXML(z,"ppt/_rels/presentation.xml.rels");if e!=nil{return documentPreview{},e}
 var deck struct{Slides []struct{
  ID string `xml:"http://schemas.openxmlformats.org/officeDocument/2006/relationships id,attr"`
  StrictID string `xml:"http://purl.oclc.org/ooxml/officeDocument/relationships id,attr"`
 } `xml:"sldIdLst>sldId"`}
 var rels struct{Relations []struct{
  ID string `xml:"Id,attr"`
  Target string `xml:"Target,attr"`
  Mode string `xml:"TargetMode,attr"`
  Type string `xml:"Type,attr"`
 } `xml:"Relationship"`}
 if xml.Unmarshal(raw,&deck)!=nil||xml.Unmarshal(relXML,&rels)!=nil||len(deck.Slides)==0{return documentPreview{},errDocumentPreview}
 available:=map[string]int{}
 for _,f:=range z.File{if slidePartPattern.MatchString(f.Name){available[f.Name]++}}
 targets:=map[string]string{}
 for _,rel:=range rels.Relations{
  if !strings.HasSuffix(rel.Type,"/slide"){continue}
  if rel.ID==""||rel.Mode!=""&&rel.Mode!="Internal"{continue}
  target:=rel.Target
  if strings.ContainsAny(target,"\\?#:")||strings.Contains(target,".."){continue}
  if strings.HasPrefix(target,"/"){target=strings.TrimPrefix(target,"/")}else{target=path.Join("ppt",target)}
  if !slidePartPattern.MatchString(target)||available[target]!=1{continue}
  if _,exists:=targets[rel.ID];exists{return documentPreview{},errDocumentPreview}
  targets[rel.ID]=target
 }
 p:=documentPreview{Kind:"table",Rows:[][]string{{"Slide","Text"}},Truncated:len(deck.Slides)>previewSlideLimit}
 totalXML,totalText:=len(raw)+len(relXML),0
 for i,slide:=range deck.Slides{
  if i>=previewSlideLimit{break}
  id:=slide.ID;if id==""{id=slide.StrictID}
  if id==""||slide.ID!=""&&slide.StrictID!=""{return documentPreview{},errDocumentPreview}
  file:=targets[id];if file==""{return documentPreview{},errDocumentPreview}
  payload,e:=previewXML(z,file);if e!=nil{return documentPreview{},e}
  totalXML+=len(payload);if totalXML>previewPresentationXMLLimit{p.Truncated=true;break}
  text,clipped,e:=previewSlideText(payload,previewTextLimit-totalText);if e!=nil{return documentPreview{},e}
  p.Rows=append(p.Rows,[]string{strconv.Itoa(i+1),text})
  totalText+=len(text)
  if clipped||totalText>=previewTextLimit{p.Truncated=true;break}
 }
 if len(p.Rows)==1{return documentPreview{},errDocumentPreview}
 return p,nil
}

func previewSlideText(payload []byte,budget int)(string,bool,error){
 d:=xml.NewDecoder(bytes.NewReader(payload))
 var b strings.Builder
 inText:=false
 for{
  token,e:=d.Token();if e==io.EOF{break};if e!=nil{return "",false,errDocumentPreview}
  switch v:=token.(type){
  case xml.StartElement:
   if isDrawingText(v.Name,"t"){inText=true}
  case xml.EndElement:
   if isDrawingText(v.Name,"t"){inText=false}
   if isDrawingText(v.Name,"p"){b.WriteByte('\n')}
  case xml.CharData:
   if inText{b.Write(v)}
  }
  if b.Len()>budget{
   text:=b.String()[:budget];for !utf8.ValidString(text){text=text[:len(text)-1]}
   return text,true,nil
  }
 }
 return b.String(),false,nil
}

func isDrawingText(name xml.Name,local string)bool{
 return name.Local==local&&(name.Space=="http://schemas.openxmlformats.org/drawingml/2006/main"||name.Space=="http://purl.oclc.org/ooxml/drawingml/main")
}
