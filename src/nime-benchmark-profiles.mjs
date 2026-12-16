export const benchmarkProfiles=Object.freeze({
 '360p30':Object.freeze({width:640,height:360,fps:30,bitrate:1000000}),
 '720p30':Object.freeze({width:1280,height:720,fps:30,bitrate:2500000}),
 '1080p60':Object.freeze({width:1920,height:1080,fps:60,bitrate:6000000}),
 '1440p60':Object.freeze({width:2560,height:1440,fps:60,bitrate:12000000}),
 '2160p60':Object.freeze({width:3840,height:2160,fps:60,bitrate:24000000}),
});
const levels={
 h264:['avc1.42001f','avc1.42001f','avc1.42002a','avc1.420033','avc1.420034'],
 vp8:['vp8','vp8','vp8','vp8','vp8'],
 vp9:['vp09.00.31.08','vp09.00.31.08','vp09.00.41.08','vp09.00.50.08','vp09.00.51.08'],
 av1:['av01.0.05M.08','av01.0.05M.08','av01.0.09M.08','av01.0.12M.08','av01.0.13M.08'],
};
export function benchmarkConfig(profile,codec){
 if(!Object.hasOwn(benchmarkProfiles,profile)||!Object.hasOwn(levels,codec))throw Error('Invalid benchmark profile');
 return {...benchmarkProfiles[profile],codec:levels[codec][Object.keys(benchmarkProfiles).indexOf(profile)]};
}
// Preferences are not proof that a browser actually uses hardware.
export function compareBenchmarkRuns(hardware,software){
 const valid=r=>r?.status==='complete'&&r.frameIntegrity===true&&r.decodedFrames===r.submittedFrames&&Number.isFinite(r.encodeMs)&&r.encodeMs>0&&Number.isFinite(r.decodeMs)&&r.decodeMs>0;
 if(!valid(hardware)||!valid(software)||hardware.accelerationRequested!=='prefer-hardware'||software.accelerationRequested!=='prefer-software'||hardware.codec!==software.codec||hardware.profile!==software.profile||hardware.submittedFrames!==software.submittedFrames)return {status:'insufficient-evidence'};
 return {status:'observed',encodeRatio:software.encodeMs/hardware.encodeMs,decodeRatio:software.decodeMs/hardware.decodeMs,hardwarePreferenceFps:hardware.submittedFrames*1000/hardware.encodeMs,softwarePreferenceFps:software.submittedFrames*1000/software.encodeMs};
}
