import assert from 'node:assert/strict';
import {frameRoute} from '../server/frame.js';
const originalFetch=globalThis.fetch;const calls=[];
globalThis.fetch=async(address,options)=>{
 const u=new URL(address);calls.push({u,options});assert.equal(u.origin,'https://api.framextv.tech');
 if(u.pathname==='/api/stream')return Response.json({success:true,sources:[{url:'https://api.framextv.tech/api/proxy?url=https%3A%2F%2Fvideo.test%2Fmaster.m3u8',language:'en'},{url:'https://cdn.test/video.mp4'}]});
 if(u.pathname==='/api/proxy'){
  if(u.searchParams.get('url')?.includes('master.m3u8'))return new Response('#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI="key.bin"\n#EXTINF:10,\nsegment.ts',{headers:{'Content-Type':'application/vnd.apple.mpegurl'}});
  return new Response(new Uint8Array([1,2,3]),{status:206,headers:{'Content-Type':'video/mp2t','Content-Range':'bytes 0-2/3'}});
 }
 return Response.json({success:true,providers:[]});
};
try{
 const response=await frameRoute(new Request('https://frangaflix.test/api/frame/stream?id=1084244&type=movie&provider=headhunter&title=Toy+Story+5&year=2026'));
 assert.equal(response.status,200);const data=await response.json();assert.ok(data.sources[0].url.startsWith('https://frangaflix.test/api/frame/media?path='));assert.equal(data.sources[1].url,'https://cdn.test/video.mp4','external media server URL unchanged');assert.equal(calls[0].u.searchParams.get('provider'),'headhunter');
 const master=await frameRoute(new Request(data.sources[0].url));const text=await master.text();assert.match(text,/https:\/\/video.test\/segment.ts/);assert.match(text,/URI="https:\/\/video.test\/key.bin"/);
 const segment=await frameRoute(new Request('https://frangaflix.test/api/frame/media?path='+encodeURIComponent('/api/proxy?url=https://video.test/segment.ts'),{headers:{Range:'bytes=0-2'}}));assert.equal(segment.status,206);assert.equal(segment.headers.get('Content-Range'),'bytes 0-2/3');assert.equal(calls.at(-1).options.headers.Range,'bytes=0-2');assert.equal((await segment.arrayBuffer()).byteLength,3);
 const detail=await frameRoute(new Request('https://frangaflix.test/api/frame/details?id=603&type=movie'));assert.equal(detail.status,200);assert.equal(calls.at(-1).u.pathname,'/api/details');assert.equal(calls.at(-1).u.searchParams.get('id'),'603');
 const legacyDetail=await frameRoute(new Request('https://frangaflix.test/api/frame/api/details?id=1399&type=tv'));assert.equal(legacyDetail.status,200);
 const before=calls.length;
 for(const query of ['id=../secret&type=movie','id=603&type=bad','id=603&type=movie&url=https://evil.test'])assert.equal((await frameRoute(new Request('https://frangaflix.test/api/frame/details?'+query))).status,400);

 for(const request of [new Request('https://frangaflix.test/api/frame/media?path=https://evil.test/x'),new Request('https://frangaflix.test/api/frame/stream?id=1&type=movie&provider=bad/id'),new Request('https://frangaflix.test/api/frame/search?url=https://evil.test')])assert.equal((await frameRoute(request)).status,400);
 assert.equal((await frameRoute(new Request('https://frangaflix.test/api/frame/providers',{method:'POST'}))).status,405);
 assert.equal((await frameRoute(new Request('https://frangaflix.test/api/frame/providers',{headers:{Origin:'https://evil.test'}}))).status,403);assert.equal(calls.length,before,'invalid requests never reach upstream');
}finally{globalThis.fetch=originalFetch}
console.log('Pasó Netlify Frame: Headhunter, origen, rutas fijas, URLs externas, listas HLS y rangos de video.');
