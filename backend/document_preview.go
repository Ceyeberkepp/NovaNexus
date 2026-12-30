package main

import (
 "archive/zip"
 "bytes"
 "encoding/csv"
 "encoding/json"
 "encoding/xml"
 "errors"
 "io"
 "net/http"
 "path"
 "sort"
 "strconv"
 "strings"
 "unicode/utf8"
)

const previewInputLimit=10<<20
const previewXMLLimit=2<<20
const previewTextLimit=128<<10
var errDocumentPreview=errors.New("Document preview unavailable; download the original file")
type documentPreview struct{
 Kind string `json:"kind"`
 Text string `json:"text,omitempty"`
 Rows [][]string `json:"rows,omitempty"`
 Sheet string `json:"sheet,omitempty"`
 Sheets []string `json:"sheets,omitempty"`
 SheetIndex int `json:"sheetIndex"`
 Truncated bool `json:"truncated"`
}
func previewXML(z *zip.Reader,name string)([]byte,error){
 for _,f:=range z.File{
  if f.Name!=name{continue}
  if f.UncompressedSize64>previewXMLLimit{return nil,errDocumentPreview}
  rc,e:=f.Open();if e!=nil{return nil,errDocumentPreview};defer rc.Close()
  data,e:=io.ReadAll(io.LimitReader(rc,previewXMLLimit+1))
  if e!=nil||len(data)>previewXMLLimit{return nil,errDocumentPreview}
  return data,nil
 }
 return nil,errDocumentPreview
}
// Only the textual XML payload is read. No extraction to disk, external links,
// macros, formulas, HTML, or embedded objects are executed or rendered.
func buildDocumentPreview(name string,data []byte)(documentPreview,error){return buildDocumentPreviewSheet(name,data,0)}
func buildDocumentPreviewSheet(name string,data []byte,selected int)(documentPreview,error){
 if len(data)==0||len(data)>previewInputLimit{return documentPreview{},errDocumentPreview}
 ext:=strings.ToLower(path.Ext(name))
 if selected<0||selected>=100||(ext!=".xlsx"&&selected!=0){return documentPreview{},errDocumentPreview}
 switch ext{
 case ".txt",".md",".log",".csv":
  if !utf8.Valid(data)||bytes.IndexByte(data,0)>=0{return documentPreview{},errDocumentPreview}
  data=bytes.TrimPrefix(data,[]byte{0xef,0xbb,0xbf})
  if ext==".csv"{
   reader:=csv.NewReader(bytes.NewReader(data));reader.FieldsPerRecord=-1
   p:=documentPreview{Kind:"table",Rows:make([][]string,0)}
   total:=0
   for len(p.Rows)<100{
    row,e:=reader.Read();if e==io.EOF{return p,nil};if e!=nil{return documentPreview{},errDocumentPreview}
    if len(row)>40{row=row[:40];p.Truncated=true}
    for i,v:=range row{if len(v)>2048{row[i]=string([]rune(v)[:min(len([]rune(v)),512)]);p.Truncated=true};total+=len(row[i])}
    if total>previewTextLimit{p.Truncated=true;return p,nil};p.Rows=append(p.Rows,row)
   }
   // Distinguish exactly 100 rows from a partial table.
   if _,e:=reader.Read();e!=io.EOF{p.Truncated=true};return p,nil
  }
  p:=documentPreview{Kind:"text"}
  if len(data)>previewTextLimit{data=data[:previewTextLimit];for !utf8.Valid(data){data=data[:len(data)-1]};p.Truncated=true}
  p.Text=string(data);return p,nil
 case ".docx",".xlsx",".pptx":
  z,e:=zip.NewReader(bytes.NewReader(data),int64(len(data)));if e!=nil||len(z.File)>2000{return documentPreview{},errDocumentPreview}
  if ext==".docx"{
   raw,e:=previewXML(z,"word/document.xml");if e!=nil{return documentPreview{},e}
   decoder:=xml.NewDecoder(bytes.NewReader(raw));var b strings.Builder
   p:=documentPreview{Kind:"text"};inText:=false
   for{tok,e:=decoder.Token();if e==io.EOF{break};if e!=nil{return documentPreview{},errDocumentPreview}
    switch v:=tok.(type){
    case xml.StartElement:if v.Name.Local=="t"{inText=true}
    case xml.EndElement:if v.Name.Local=="t"{inText=false};if v.Name.Local=="p"{b.WriteByte('\n')}
    case xml.CharData:if inText{b.Write(v)}
    }
    if b.Len()>previewTextLimit{p.Truncated=true;break}
   }
   p.Text=b.String();if len(p.Text)>previewTextLimit{p.Text=p.Text[:previewTextLimit];for !utf8.ValidString(p.Text){p.Text=p.Text[:len(p.Text)-1]}}
   return p,nil
  }
  if ext==".pptx"{return previewPresentation(z)}
  return previewSpreadsheet(z,selected)
 }
 return documentPreview{},errDocumentPreview
}
type previewRichText struct{Text string `xml:"t"`; Runs []struct{Text string `xml:"t"`} `xml:"r"`}
func (v previewRichText) bounded()(string,bool){
 var b strings.Builder
 truncated:=false
 appendText:=func(text string){
  room:=2048-b.Len()
  if len(text)>room{ text=text[:room];for !utf8.ValidString(text){text=text[:len(text)-1]};truncated=true }
  b.WriteString(text)
 }
 appendText(v.Text)
 for _,run:=range v.Runs{appendText(run.Text);if truncated{break}}
 return b.String(),truncated
}
type spreadsheetCell struct{Ref string `xml:"r,attr"`; Type string `xml:"t,attr"`; Value string `xml:"v"`; Inline previewRichText `xml:"is"`}
type spreadsheetRow struct{Cells []spreadsheetCell `xml:"c"`}
type previewSheet struct{Name,File string}
// Read workbook ordering through its local relationships. Never follow external
// URLs or paths outside the worksheet directory. Old minimal fixtures lacking
// both metadata parts fall back to bounded, explicitly named worksheet files.
func previewSheets(z *zip.Reader)([]previewSheet,bool,error){
 files:=map[string]bool{};hasWorkbook,hasRels:=false,false
 for _,f:=range z.File{
  if f.Name=="xl/workbook.xml"{hasWorkbook=true}
  if f.Name=="xl/_rels/workbook.xml.rels"{hasRels=true}
  if strings.HasPrefix(f.Name,"xl/worksheets/sheet")&&strings.HasSuffix(f.Name,".xml")&&!strings.Contains(strings.TrimPrefix(f.Name,"xl/worksheets/"),"/"){files[f.Name]=true}
 }
 var sheets []previewSheet
 if hasWorkbook||hasRels{
  if !hasWorkbook||!hasRels{return nil,false,errDocumentPreview}
  raw,e:=previewXML(z,"xl/workbook.xml");if e!=nil{return nil,false,e}
  relationships,e:=previewXML(z,"xl/_rels/workbook.xml.rels");if e!=nil{return nil,false,e}
  var workbook struct{Sheets []struct{Name string `xml:"name,attr"`; ID string `xml:"id,attr"`} `xml:"sheets>sheet"`}
  var rels struct{Relations []struct{ID string `xml:"Id,attr"`; Target string `xml:"Target,attr"`; Mode string `xml:"TargetMode,attr"`; Type string `xml:"Type,attr"`} `xml:"Relationship"`}
  if xml.Unmarshal(raw,&workbook)!=nil||xml.Unmarshal(relationships,&rels)!=nil{return nil,false,errDocumentPreview}
  targets:=map[string]string{}
  for _,rel:=range rels.Relations{
   if rel.Mode!=""&&rel.Mode!="Internal"{continue}
   if !strings.HasSuffix(rel.Type,"/worksheet"){continue}
   target:=rel.Target
   if strings.ContainsAny(target,"\\\\?#:")||strings.Contains(target,".."){continue}
   if strings.HasPrefix(target,"/"){target=strings.TrimPrefix(target,"/")}else{target=path.Join("xl",target)}
   if !files[target]||targets[rel.ID]!=""{continue}
   targets[rel.ID]=target
  }
  for _,sheet:=range workbook.Sheets{
   file:=targets[sheet.ID];if file==""{continue}
   name:=sheet.Name;if name==""||len(name)>256{name=path.Base(file)}
   sheets=append(sheets,previewSheet{Name:name,File:file})
  }
 }else{
  var names []string;for file:=range files{names=append(names,file)};sort.Strings(names)
  for _,file:=range names{sheets=append(sheets,previewSheet{Name:path.Base(file),File:file})}
 }
 if len(sheets)==0{return nil,false,errDocumentPreview}
 limited:=len(sheets)>100;if limited{sheets=sheets[:100]}
 return sheets,limited,nil
}
func previewSpreadsheet(z *zip.Reader,selected int)(documentPreview,error){
 sheets,limited,e:=previewSheets(z)
 if e!=nil||selected>=len(sheets){return documentPreview{},errDocumentPreview}
 raw,e:=previewXML(z,sheets[selected].File);if e!=nil{return documentPreview{},e}
 labels:=make([]string,len(sheets));for i,sheet:=range sheets{labels[i]=sheet.Name}
 var shared struct{Items []previewRichText `xml:"si"`}
 for _,f:=range z.File{if f.Name=="xl/sharedStrings.xml"{b,e:=previewXML(z,f.Name);if e!=nil||xml.Unmarshal(b,&shared)!=nil{return documentPreview{},errDocumentPreview};break}}
 p:=documentPreview{Kind:"table",Sheet:sheets[selected].Name,Sheets:labels,SheetIndex:selected,Rows:[][]string{{"Cell","Value"}},Truncated:limited}
 d:=xml.NewDecoder(bytes.NewReader(raw));total:=0
 for{tok,e:=d.Token();if e==io.EOF{return p,nil};if e!=nil{return documentPreview{},errDocumentPreview}
  start,ok:=tok.(xml.StartElement);if !ok||start.Name.Local!="row"{continue}
  var row spreadsheetRow;if d.DecodeElement(&row,&start)!=nil{return documentPreview{},errDocumentPreview}
  for _,cell:=range row.Cells{
   if len(p.Rows)>=201{p.Truncated=true;return p,nil}
   value:=cell.Value
   if cell.Type=="s"{i,e:=strconv.Atoi(value);if e!=nil||i<0||i>=len(shared.Items){return documentPreview{},errDocumentPreview};var clipped bool;value,clipped=shared.Items[i].bounded();p.Truncated=p.Truncated||clipped}
   if cell.Type=="inlineStr"{var clipped bool;value,clipped=cell.Inline.bounded();p.Truncated=p.Truncated||clipped}
   if len(value)>2048{r:=[]rune(value);value=string(r[:min(len(r),512)]);p.Truncated=true}
   total+=len(cell.Ref)+len(value);if total>previewTextLimit{p.Truncated=true;return p,nil}
   p.Rows=append(p.Rows,[]string{cell.Ref,value})
  }
 }
}
func serveDocumentPreview(w http.ResponseWriter,name string,data []byte){serveDocumentPreviewSheet(w,name,data,0)}
func serveDocumentPreviewRequest(w http.ResponseWriter,r *http.Request,name string,data []byte){
 selected:=0;if r.URL.Query().Has("sheet"){var e error;selected,e=strconv.Atoi(r.URL.Query().Get("sheet"));if e!=nil{selected=-1}}
 serveDocumentPreviewSheet(w,name,data,selected)
}
func serveDocumentPreviewSheet(w http.ResponseWriter,name string,data []byte,selected int){
 w.Header().Set("Cache-Control","private, no-store")
 w.Header().Set("X-Content-Type-Options","nosniff")
 w.Header().Set("Content-Type","application/json")
 p,e:=buildDocumentPreviewSheet(name,data,selected);if e!=nil{w.WriteHeader(http.StatusUnprocessableEntity);_ = json.NewEncoder(w).Encode(map[string]string{"error":errDocumentPreview.Error()});return}
 w.WriteHeader(http.StatusOK);_ = json.NewEncoder(w).Encode(p)
}
