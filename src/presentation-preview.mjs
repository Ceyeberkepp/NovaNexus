export function previewSlides(result) {
 if (result?.kind!=='table'||!Array.isArray(result.rows)||result.rows.length<2||result.rows.length>21) return null;
 const [header,...rows]=result.rows;
 if (!Array.isArray(header)||header.length!==2||header[0]!=='Slide'||header[1]!=='Text') return null;
 let size=0;
 for (let index=0;index<rows.length;index++) {
  const row=rows[index];
  if (!Array.isArray(row)||row.length!==2||row[0]!==String(index+1)||typeof row[1]!=='string') return null;
  size+=new TextEncoder().encode(row[1]).length;
  if (size>128*1024) return null;
 }
 return rows.map(row=>row[1]);
}
export function movePreviewSlide(index,delta,count) {
 if (!Number.isInteger(count)||count<=0) return 0;
 return Math.max(0,Math.min(count-1,index+delta));
}
