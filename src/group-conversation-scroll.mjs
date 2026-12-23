export function countNewGroupMessages(messages,previousLatest){
 if(!Number.isSafeInteger(previousLatest)||previousLatest<=0)return 0;
 const newer=new Set();
 for(const message of messages){
  const id=Number(message.id);
  if(Number.isSafeInteger(id)&&id>previousLatest)newer.add(id);
 }
 return newer.size;
}
export function isNearGroupLatest({scrollHeight,scrollTop,clientHeight},threshold=48){
 return scrollHeight-scrollTop-clientHeight<threshold;
}
