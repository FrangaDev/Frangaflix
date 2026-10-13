import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const ts=new Uint8Array(512);ts[0]=ts[188]=ts[376]=0x47;
const inventory=[{id:'bowler',name:'Bowler',category:'movie_tv',status:'available'},{id:'miner',name:'Miner',category:'movie_tv',status:'available'},{id:'new_provider',name:'Nuevo proveedor',category:'movie_tv',status:'available'},{id:'disabled',category:'movie_tv',status:'maintenance'},{id:'anime',category:'anime',status:'available'},{id:'bad/id',category:'movie_tv',status:'available'}];
const seen=[],statuses=[];
let catalogCalls=0;
const context={window:{},URL,URLSearchParams,AbortSignal,Date,TextDecoder,FxPreferences:{get:()=> 'en'},fetch:async address=>{
 const u=new URL(String(address),'https://frangaflix.test');
 if(u.pathname==='/api/frame/providers'){catalogCalls++;return Response.json({providers:inventory})}
 if(u.pathname==='/api/frame/stream'){
  const p=u.searchParams.get('provider');seen.push(p);
  if(p==='bowler')return Response.json({success:true,sources:[{url:'https://media.test/hindi.mp4',type:'mp4',language:'hi'}]});
  if(p==='miner')return Response.json({success:true,sources:[{url:'https://media.test/master.m3u8',headers:{},language:'en',type:'hls'}]});
  return Response.json({success:true,sources:[...Array.from({length:7},(_,i)=>({url:'https://media.test/broken'+i+'.mp4',language:'hi',type:'mp4'})),{url:'https://media.test/english.mp4',language:'en',type:'mp4',headers:{Referer:'https://provider.test/'}}]});
 }
 if(u.pathname==='/master.m3u8')return new Response('#EXTM3U\n#EXT-X-STREAM-INF:RESOLUTION=640x360\nbad.m3u8\n#EXT-X-STREAM-INF:RESOLUTION=1280x720\ngood.m3u8');
 if(u.pathname==='/good.m3u8')return new Response('#EXTM3U\n#EXTINF:10,\nsegment.ts');
 if(/bad|broken/.test(u.pathname))return new Response('<html>Error</html>',{status:503});
 return new Response(ts);
}};
context.window=context;vm.createContext(context);
for(const file of ['audio-policy.js','sources.js'])vm.runInContext(await readFile(new URL('../web/'+file,import.meta.url),'utf8'),context);
const signal=new AbortController().signal;
const result=await context.NativeSources.resolve({id:'1',title:'Prueba',type:'movie'},{season:1,episode:1},'',signal,(message,rows)=>{if(rows)statuses.push(rows.length)});
assert.deepEqual(seen.sort(),['bowler','headhunter','hog_rider','lavahound','miner','new_provider','super_barbarian','valkyrie']);
assert.equal(result.needsAudioChoice,false);
assert.equal(result.sources[0].audioCode,'en','English before Hindi');
assert.ok(result.sources.some(s=>s.provider==='new_provider'&&s.url.endsWith('english.mp4')),'sources after the sixth are checked');
assert.ok(result.sources.some(s=>s.provider==='miner'),'empty headers do not eliminate provider');assert.ok(!result.sources.some(s=>s.verified),'automatic mode leaves playback verification to the player');
assert.equal(result.diagnostics.length,8);assert.equal(statuses.at(-1),8);
await context.NativeSources.providers();assert.equal(catalogCalls,1,'selector and automatic mode share inventory');
assert.equal(context.FxAudio.rank({lang:'en-US'},'en'),0);
assert.equal(context.FxAudio.rank({lang:'hi'},'en'),3);
assert.equal(context.FxAudio.rank({lang:'es-MX'},'en'),3);
assert.equal(context.FxAudio.rank({lang:'und'},'en'),1);
const fallback=await context.NativeSources.resolve({id:'1',type:'movie'},{season:1,episode:1},'bowler',signal,()=>{});
assert.equal(fallback.needsAudioChoice,false,'Hindi is tried when English is unavailable');
let stored=JSON.stringify({audioPreference:'es-419',provider:'bowler',volume:.4});
const prefs={window:{},localStorage:{getItem:()=>stored,setItem:(k,v)=>stored=v}};prefs.window=prefs;vm.createContext(prefs);
const preferenceCode=await readFile(new URL('../web/preferences.js',import.meta.url),'utf8');vm.runInContext(preferenceCode,prefs);
assert.equal(prefs.FxPreferences.get('audioPreference'),'en');assert.equal(prefs.FxPreferences.get('provider'),'');assert.equal(prefs.FxPreferences.get('volume'),.4);assert.equal(prefs.FxPreferences.get('mode'),'direct');
prefs.FxPreferences.set('mode','embed');prefs.FxPreferences.set('audioPreference','es-ES');vm.runInContext(preferenceCode,prefs);assert.equal(prefs.FxPreferences.get('audioPreference'),'es-ES','migration only runs once');assert.equal(prefs.FxPreferences.get('mode'),'embed','manual player choice survives reload');
console.log('Pasaron proveedores: catálogo compartido, nuevos proveedores, cabeceras, variantes HLS, fuentes posteriores, inglés y migración.');
