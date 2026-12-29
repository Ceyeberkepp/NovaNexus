import {parseGifReference} from './giphy-chat.mjs';
export function normalizeDirectChatQuery(value){
 return typeof value==='string'?value.trim().toLocaleLowerCase().replace(/\s+/g,' '):'';
}
export function filterDirectChatMessages(messages,query){
 const term=normalizeDirectChatQuery(query);
 if(!term)return messages;
 return messages.filter(message=>{
  const text=parseGifReference(message.text)?'GIF':message.text;
  return [text,message.attachment?.name].some(value=>normalizeDirectChatQuery(value).includes(term));
 });
}
