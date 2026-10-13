import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const ts=new Uint8Array(512);ts[0]=ts[188]=ts[376]=0x47;
let mode='range';const seen=[],requests=[];
const context={window:{},URL,URLSearchParams,AbortSignal,Date,TextDecoder,FxPreferences:{get:()=> 'en'},fetch:async(address,options={})=>{
 const u=new URL(String(address),'https://frangaflix.test');requests.push({path:u.pathname,range:!!options.headers?.Range});
 if(u.pathname==='/api/frame/providers')return Response.json({providers:[{id:'bowler',name:'Bowler',category:'movie_tv',status:'available'}]});
 if(u.pathname==='/api/frame/stream'){
  seen.push(u.searchParams.get('provider'));assert.equal(u.searchParams.get('id'),'1084244');assert.equal(u.searchParams.get('title'),'Toy Story 5');
  const provider=u.searchParams.get('provider');
  return Response.json({success:true,sources:provider==='headhunter'?[{url:'https://media.test/master.m3u8',type:'hls',language:'en',server:'Headhunter',headers:{}}]:provider==='bowler'?[{url:'https://media.test/hindi.mp4',type:'mp4',language:'hi'}]:[]});
 }
 if(u.pathname==='/master.m3u8'){
  if(mode==='pending')throw new TypeError('Fetch failed');
  if(mode==='invalid')return new Response('<html>Not a video</html>');
  return new Response('#EXTM3U\n#EXTINF:10,\nsegment.ts');
 }
 if(u.pathname==='/segment.ts'&&options.headers?.Range)return new Response('Range unsupported',{status:416});
 return new Response(ts);
}};context.window=context;vm.createContext(context);
for(const file of ['audio-policy.js','sources.js'])vm.runInContext(await readFile(new URL('../web/'+file,import.meta.url),'utf8'),context);
const media={id:'1084244',title:'Toy Story 5',year:'2026',type:'movie'},episode={season:1,episode:1},controller=new AbortController();
let result=await context.NativeSources.resolve(media,episode,'',controller.signal,()=>{});
assert.ok(seen.includes('headhunter'),'known provider is queried even if catalog omits it');
assert.equal(result.provider,'headhunter');assert.equal(result.sources[0].audioCode,'en');assert.equal(result.sources[0].verified,false);assert.ok(!requests.some(r=>r.path==='/master.m3u8'||r.path==='/segment.ts'),'automatic does not prefetch video or audio');
mode='pending';result=await context.NativeSources.resolve(media,episode,'',controller.signal,()=>{});
assert.equal(result.provider,'headhunter','English source is not discarded because a preliminary fetch fails');
assert.equal(result.sources[0].verified,false);assert.equal(result.sources[0].verification,'player');assert.equal(result.needsAudioChoice,false);
assert.match(result.diagnostics.find(p=>p.provider==='headhunter').message,/para probar/);
assert.ok(context.FxAudio.sort([{audioRank:3,audioCode:'hi'},{audioRank:1,audioCode:'und'}])[0].audioCode==='und','unidentified audio is tried before confirmed foreign audio');
mode='invalid';result=await context.NativeSources.resolve(media,episode,'headhunter',controller.signal,()=>{});assert.equal(result.provider,'headhunter','actual playback decides whether the source fails');
controller.abort();await assert.rejects(context.NativeSources.resolve(media,episode,'',controller.signal,()=>{}),'cancellation is not converted into a fallback');
console.log('Pasó regresión simulada con Toy Story 5: Headhunter omitido y reproducción sin comprobadores previos.');
