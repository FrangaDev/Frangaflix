import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../web/cast.js',import.meta.url),'utf8');
function fixture(available=true){
 const nodes=new Map(),el=id=>{if(!nodes.has(id))nodes.set(id,{textContent:'',value:'',addEventListener(){}});return nodes.get(id)};
 const loads=[],scripts=[],timers=[];let options=0,requests=0,current=null;
 const session={loadMedia:async request=>loads.push(request)};
 const castContext={setOptions(){options++},addEventListener(){},getCurrentSession:()=>current,requestSession:async()=>{requests++;return current=session}};
 class MediaInfo{constructor(url,type){this.contentId=url;this.contentType=type}}
 class LoadRequest{constructor(media){this.media=media}}
 const sdk={cast:{framework:{CastContext:{getInstance:()=>castContext},CastContextEventType:{CAST_STATE_CHANGED:'state'},CastState:{CONNECTED:'connected'}}},chrome:{cast:{AutoJoinPolicy:{ORIGIN_SCOPED:'origin'},ErrorCode:{CANCEL:'cancel'},media:{MediaInfo,LoadRequest,GenericMediaMetadata:class{}}}}};
 const ctx={document:{getElementById:el,createElement:()=>({}),head:{append:s=>scripts.push(s)}},setTimeout:fn=>timers.push(fn),NativeSources:{kind:()=> 'hls'}};ctx.window=ctx;if(available)Object.assign(ctx,sdk);vm.createContext(ctx);vm.runInContext(source,ctx);for(const fn of timers)fn();
 return {ctx,el,loads,scripts,sdk,get options(){return options},get requests(){return requests}};
}
const f=fixture();
assert.equal(f.ctx.FxCast.initialize(),true,'already initialized SDK stays available');
assert.equal(f.ctx.FxCast.initialize(),true);assert.equal(f.options,1,'configure receiver once');
f.ctx.FxCast.update({source:{url:'https://example.test/movie.m3u8'},media:{title:'Prueba'},episode:{season:1,episode:2},video:{currentTime:123,paused:false}});
await f.ctx.FxCast.cast();assert.equal(f.requests,1);assert.equal(f.loads.length,1);assert.equal(f.loads[0].currentTime,123);assert.equal(f.loads[0].media.contentType,'application/x-mpegURL');assert.equal(f.loads[0].autoplay,true);assert.match(f.el('player-status').textContent,/Transmitiendo/);
await f.ctx.FxCast.cast();assert.equal(f.requests,1,'reuse connected receiver');assert.equal(f.loads.length,2);
f.ctx.FxCast.clear();await f.ctx.FxCast.cast();assert.equal(f.loads.length,2);assert.match(f.el('player-status').textContent,/Reproducir/);
const late=fixture(false);assert.equal(late.scripts.length,1);late.ctx.FxCast.update({source:{url:'https://example.test/movie.mp4'}});await late.ctx.FxCast.cast();assert.match(late.el('player-status').textContent,/no está disponible/);Object.assign(late.ctx,late.sdk);assert.equal(late.ctx.FxCast.initialize(),true);await late.ctx.FxCast.cast();assert.equal(late.loads.length,1,'SDK that loads later can cast');
console.log('Passed Cast: repeated initialization, receiver selection/reuse, playback position, empty source, unavailable and delayed SDK.');
