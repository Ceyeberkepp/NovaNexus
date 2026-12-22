export const groupEmojis=[
 ['😀','smile happy'],['😂','laugh tears'],['😊','blush smile'],['😍','love heart eyes'],['😉','wink'],['😎','cool sunglasses'],['😢','sad cry'],['😡','angry'],['😮','surprise'],['🤔','thinking'],['❤️','heart love'],['👍','thumb up'],['👎','thumb down'],['👏','clap'],['🙌','celebrate'],['🙏','thanks pray'],['🎉','party'],['🔥','fire'],['✅','check'],['👋','wave'],['🤣','rolling laugh'],['🥰','affection'],['😭','crying'],['😅','sweat laugh'],['🤝','handshake'],['💯','hundred'],['🚀','rocket'],['💡','idea'],['👀','eyes'],['💜','purple heart'],['⭐','star'],['☕','coffee'],['🎂','birthday cake'],['🌎','earth'],['💻','computer'],['📅','calendar'],['📌','pin'],['⚠️','warning'],['❌','cross'],['💪','strong flex']
];
export function findGroupEmojis(query=''){
 const tokens=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return groupEmojis.filter(([glyph,keywords])=>tokens.every(token=>(glyph+' '+keywords).includes(token)));
}
export function insertGroupEmoji(draft,glyph,start,end){
 if(!groupEmojis.some(([emoji])=>emoji===glyph))return null;
 if(!Number.isInteger(start)||!Number.isInteger(end)||start<0||end<start||end>draft.length)return null;
 // Replacing a DOM selection is supported; do not split a surrogate pair.
 const splits=i=>i>0&&i<draft.length&&/[\uD800-\uDBFF]/.test(draft[i-1])&&/[\uDC00-\uDFFF]/.test(draft[i]);
 if(splits(start)||splits(end))return null;
 const text=draft.slice(0,start)+glyph+draft.slice(end);
 if(new TextEncoder().encode(text).length>4000)return null;
 return {text,caret:start+glyph.length};
}
