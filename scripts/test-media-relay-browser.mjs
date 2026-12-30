// Local CI only. The tokens are short-lived test-room grants, not production credentials.
// No TURN credentials are supplied by the browser: they must be obtained from LiveKit.
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {chromium} from 'playwright';
import {createServer} from 'vite';

const lan = process.argv[2];
assert.match(lan ?? '', /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)\d/);
const expected = 'turn:' + lan + ':3479?transport=tcp';
const fixtureKey = 'fixture';
const fixtureSecret = 'local-qualification-secret-not-for-use-123456789';
const roomName = 'relay-ci-' + Date.now();
const encode = data => Buffer.from(JSON.stringify(data)).toString('base64url');
function token(identity) {
  const now = Math.floor(Date.now()/1000);
  const unsigned = encode({alg:'HS256',typ:'JWT'}) + '.' + encode({
    iss:fixtureKey, sub:identity, nbf:now-5, exp:now+300,
    video:{roomJoin:true,room:roomName,canPublish:true,canSubscribe:true}
  });
  return unsigned + '.' + createHmac('sha256',fixtureSecret).update(unsigned).digest('base64url');
}

const server = await createServer({configFile:false,server:{host:'127.0.0.1',port:4175,strictPort:true}});
let browser;
try {
  await server.listen();
  browser = await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--autoplay-policy=no-user-gesture-required']});
  const endpoints = [];
  for (const relayOnly of [false,true]) {
    const context = await browser.newContext({permissions:['camera','microphone']});
    const page = await context.newPage();
    await page.addInitScript(({relayOnly,expected})=>{
      const Native = window.RTCPeerConnection;
      window.qualificationPeers = [];
      window.qualificationSawRelay = false;
      // In the explicitly controlled relay case, isolate the staged alternate endpoint.
      // Preserve credentials supplied by signaling. An absent endpoint is a test failure.
      const filter = config => {
        if (!relayOnly || !config) return config;
        const servers = (config.iceServers ?? []).flatMap(server=>{
          const urls = (Array.isArray(server.urls) ? server.urls : [server.urls]).filter(url=>url===expected);
          if (!urls.length) return [];
          window.qualificationSawRelay = true;
          return [{...server,urls}];
        });
        return {...config,iceTransportPolicy:'relay',iceServers:servers};
      };
      window.RTCPeerConnection = class extends Native {
        constructor(config) { super(filter(config)); window.qualificationPeers.push(this); }
        setConfiguration(config) { return super.setConfiguration(filter(config)); }
      };
    },{relayOnly,expected});
    await page.goto('http://127.0.0.1:4175/tests/media-relay-browser.html');
    await page.waitForFunction(()=>Boolean(window.qualification),{},{timeout:15000});
    endpoints.push({page,relayOnly});
  }
  // Join concurrently: both endpoints publish and subscribe.
  await Promise.all(endpoints.map(({page,relayOnly},i)=>page.evaluate(
    ({url,token,relayOnly})=>window.qualification.join(url,token,relayOnly),
    {url:'ws://127.0.0.1:7880',token:token('participant-'+i),relayOnly}
  )));
  async function sample(page) {
    return page.evaluate(async ()=>{
      const result = {audioIn:0,videoIn:0,audioOut:0,videoOut:0,selected:[],sawRelay:window.qualificationSawRelay};
      for(const pc of window.qualificationPeers) {
        if(pc.connectionState==='closed') continue;
        const stats = await pc.getStats();
        const selected = new Set();
        for(const r of stats.values()){
          const kind = r.kind ?? r.mediaType;
          if(r.type==='inbound-rtp' && !r.isRemote) {
            if(kind==='audio') result.audioIn += r.packetsReceived ?? 0;
            if(kind==='video') result.videoIn += r.framesDecoded ?? 0;
          }
          if(r.type==='outbound-rtp' && !r.isRemote) {
            if(kind==='audio') result.audioOut += r.packetsSent ?? 0;
            if(kind==='video') result.videoOut += r.framesEncoded ?? 0;
          }
          if(r.type==='transport' && r.selectedCandidatePairId) selected.add(r.selectedCandidatePairId);
        }
        for(const id of selected) {
          const pair=stats.get(id), candidate=stats.get(pair?.localCandidateId);
          if(pair?.state==='succeeded' && candidate) result.selected.push({type:candidate.candidateType,relayProtocol:candidate.relayProtocol??null});
        }
      }
      return result;
    });
  }
  const mediaKeys=['audioIn','videoIn','audioOut','videoOut'];
  const deadline=Date.now()+60000;
  let passed=false;
  while(Date.now()<deadline){
    const a=await Promise.all(endpoints.map(({page})=>sample(page)));
    await new Promise(resolve=>setTimeout(resolve,2000));
    const b=await Promise.all(endpoints.map(({page})=>sample(page)));
    const traffic=b.every((report,i)=>mediaKeys.every(key=>report[key]>a[i][key]));
    const relay=b[1].sawRelay && b[1].selected.length>0 && b[1].selected.every(pair=>pair.type==='relay' && pair.relayProtocol==='tcp');
    if(traffic && relay){passed=true;break;}
  }
  assert.ok(passed,'No verified two-way audio/video over the server-advertised alternate TCP relay');
  console.log('PASS: automatic peer + alternate TCP relay peer, bidirectional encoded/decoded media, selected TCP relay confirmed.');
  await Promise.all(endpoints.map(({page})=>page.evaluate(()=>window.qualification.disconnect())));
} finally {
  await browser?.close();
  await server.close();
}
