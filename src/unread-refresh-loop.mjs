// Coalesce refresh requests during one in-flight read without losing them.
// Call dispose before aborting a request so stale completions cannot schedule work.
export function createUnreadRefreshLoop(read,{delay=8000,schedule=setTimeout,cancel=clearTimeout}={}){
 let active=true,busy=false,queued=false,timer=null;
 const clear=()=>{if(timer!==null){cancel(timer);timer=null;}};
 async function run(){
  if(!active)return;
  if(busy){queued=true;return;}
  clear();busy=true;
  try{await read();}
  catch{}finally{
   busy=false;
   if(active){
    if(queued){queued=false;void run();}
    else timer=schedule(()=>{timer=null;void run();},delay);
   }
  }
 }
 function dispose(){active=false;queued=false;clear();}
 return {refresh:run,dispose};
}
export function unreadStateForAccount(state,userId){
 return userId!=null&&state.userId===userId?{total:state.total,byPeer:state.byPeer}:{total:0,byPeer:{}};
}
