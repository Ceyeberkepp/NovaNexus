import {VideoPreset,supportsDynacast} from 'livekit-client';
import {cameraProfile,cameraDegradationPreference} from './media-quality.mjs';

export function cameraOptions(prefs={},preferH264=false){
 const profile=cameraProfile(prefs.callQuality);
 const capture={resolution:{width:profile.width,height:profile.height,frameRate:profile.frameRate},...(prefs.callVideoDevice?{deviceId:prefs.callVideoDevice}:{})};
 const publish={simulcast:true,degradationPreference:cameraDegradationPreference(prefs.callVideoPriority),...(preferH264?{videoCodec:'h264'}:{}),videoEncoding:{maxBitrate:profile.maxBitrate,maxFramerate:profile.frameRate},videoSimulcastLayers:profile.layers.map(args=>new VideoPreset(...args))};
 return {capture,publish,dynacast:typeof supportsDynacast==='function'&&supportsDynacast()};
}
export function preferHardwareH264(navigatorLike=globalThis.navigator){
 const apple=/iPhone|iPad|iPod/i.test(navigatorLike?.userAgent||'')||(navigatorLike?.platform==='MacIntel'&&navigatorLike?.maxTouchPoints>1);
 const supported=typeof RTCRtpSender!=='undefined'&&RTCRtpSender.getCapabilities?.('video')?.codecs?.some(c=>c.mimeType.toLowerCase()==='video/h264');
 return !!(apple&&supported);
}
