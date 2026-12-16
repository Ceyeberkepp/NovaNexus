// Original geometric sticker artwork, rendered locally to PNG. No external provider.
export const chatStickers=[
 {id:'hello',label:'Hello',glyph:'👋',color:'#ede9fe',ink:'#5b21b6'},
 {id:'thanks',label:'Thanks',glyph:'♥',color:'#fce7f3',ink:'#be185d'},
 {id:'great',label:'Great job',glyph:'★',color:'#fef3c7',ink:'#92400e'},
 {id:'celebrate',label:'Celebrate',glyph:'✦',color:'#e0e7ff',ink:'#4338ca'},
 {id:'ok',label:'OK',glyph:'✓',color:'#dcfce7',ink:'#166534'},
 {id:'on-it',label:'On it',glyph:'⚡',color:'#e0f2fe',ink:'#075985'},
];
export async function makeStickerFile(id,doc=globalThis.document){
 const sticker=chatStickers.find(s=>s.id===id);
 if(!sticker||!doc?.createElement)throw Error('Sticker unavailable');
 const canvas=doc.createElement('canvas');canvas.width=256;canvas.height=256;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('Sticker rendering unavailable');
 ctx.fillStyle=sticker.color;ctx.beginPath();ctx.arc(128,128,118,0,2*Math.PI);ctx.fill();
 ctx.fillStyle=sticker.ink;ctx.textAlign='center';ctx.textBaseline='middle';
 ctx.font='bold 88px system-ui, sans-serif';ctx.fillText(sticker.glyph,128,100);
 ctx.font='bold 28px system-ui, sans-serif';ctx.fillText(sticker.label,128,183,208);
 const blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('Sticker rendering failed')),'image/png'));
 return new File([blob],'nexus-sticker-'+id+'.png',{type:'image/png'});
}
