// Original soft electronic office-call motif, not a copy of a product sound.
// Peak amplitude remains bounded even when the paired notes overlap.
export function callTonePattern(kind){
 return kind==='incoming'?{period:2800,notes:[[0,.24,587.33,.24],[.08,.30,880,.12],[.34,.25,739.99,.24],[.42,.30,1108.73,.10],[.72,.40,659.25,.25],[.80,.32,987.77,.10]]}:{period:3000,notes:[[0,.40,440,.23],[.06,.34,660,.10],[.55,.40,523.25,.23],[.61,.34,783.99,.10]]};
}
