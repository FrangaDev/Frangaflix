import vm from 'node:vm';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const directory=new URL('../web/',import.meta.url); 
class Element {
 constructor(tag='div'){this.tagName=tag;this.value='';this.children=[];this.hidden=false;this.checked=false;this.listeners={};this.attrs={};this.classList={toggle(){},remove(){},add(){}};this.buffered={length:0};this.style={};}
 addEventListener(name,fn){(this.listeners[name]??=[]).push(fn)}
 emit(name,data={}){for(const fn of this.listeners[name]||[])fn(data)}
 setAttribute(name,value){this.attrs[name]=value}
 removeAttribute(name){delete this.attrs[name]}
 replaceChildren(...children){this.children=children;if(children[0]?.value!==undefined)this.value=children[0].value}
 append(child){this.children.push(child);if(this.children.length===1&&child.value!==undefined)this.value=child.value}
 get options(){return this.children}
 pause(){this.paused=true}
 play(){this.paused=false;return Promise.resolve()}
 load(){}
 remove(){}
 click(){this.onclick?.()}
 addTextTrack(){const track={cues:[],mode:'disabled',addCue(c){this.cues.push(c)},removeCue(c){this.cues=this.cues.filter(x=>x!==c)}};this.track=track;return track}
 canPlayType(){return 'probably'}
}
const elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id)};
get('provider-select').value='';get('subtitle-offset').value=0;
const preferences={quality:'800',audio:'es',audioPreference:'es-419',subtitle:'es-419',autoSubtitles:false,autoNext:false,provider:''};
let latestHls,resolveCalls=[],progress=[];
class Hls {
 static isSupported(){return true}
 static Events={ERROR:'error',MANIFEST_PARSED:'manifest',AUDIO_TRACKS_UPDATED:'audio',LEVEL_SWITCHED:'level'};
 static ErrorTypes={MEDIA_ERROR:'media',NETWORK_ERROR:'network'};
 constructor(){latestHls=this;this.listeners={};this.levels=[{width:1280,height:720},{width:1920,height:800}];this.audioTracks=[{lang:'en'},{lang:'es'}];this.audioTrack=0}
 on(n,fn){this.listeners[n]=fn} emit(n,data){this.listeners[n]?.(n,data)}
 loadSource(url){this.url=url} attachMedia(video){this.video=video} destroy(){} startLoad(){} recoverMediaError(){}
}
const timers=new Map();let timerId=0;
const context={window:{},document:{getElementById:get,createElement:t=>new Element(t),addEventListener(){}},localStorage:{getItem(){return null},setItem(){}},AbortController,AbortSignal,TextDecoder,URL,URLSearchParams,VTTCue:class{constructor(start,end,text){this.startTime=start;this.endTime=end;this.text=text}},setTimeout(fn){timers.set(++timerId,fn);return timerId},clearTimeout(id){timers.delete(id)},setInterval(fn){timers.set(++timerId,fn);return timerId},clearInterval(id){timers.delete(id)},fetch:async()=>({ok:true,json:async()=>({providers:[]}),arrayBuffer:async()=>new TextEncoder().encode('1\n00:00:01,000 --> 00:00:02,000\nHola').buffer}),Hls,FxPreferences:{get:n=>preferences[n],set(n,v){preferences[n]=v}},NativeSources:null};
context.window=context;context.CaptionSettings={getOffset:()=>0,describeOffset(){},rememberOffset(){}};
context.NativeSources={kind:()=> 'hls',resolve:async(m,e,p,signal,status,excluded)=>{resolveCalls.push(excluded?Array.from(excluded):[]);return {provider:excluded?'headhunter':'bowler',sources:(excluded?['https://video.test/3']:['https://video.test/1','https://video.test/2']).map(url=>({url,type:'hls',audioRank:0,audioCode:'es-419',audioLabel:'Español latino'})),subtitles:[]}}};
vm.createContext(context);vm.runInContext(await readFile(new URL('audio-policy.js',directory),'utf8'),context);vm.runInContext(await readFile(new URL('timing.js',directory),'utf8'),context);vm.runInContext(await readFile(new URL('direct.js',directory),'utf8'),context);
await context.DirectPlayer.play({id:'1',type:'tv',title:'Prueba'}, {season:1,episode:2}, 100, (time,duration)=>progress.push([time,duration]));
let video=get('player').children[0];video.duration=200;video.currentTime=0;video.emit('loadedmetadata');assert.equal(video.currentTime,100);
latestHls.emit('manifest');assert.equal(latestHls.nextLevel,1,'restore resolution rather than fragile level index');
latestHls.emit('audio');assert.equal(latestHls.audioTrack,1,'restore preferred audio language');
video.currentTime=123;latestHls.emit('error',{fatal:true,type:'other'});
video=get('player').children[0];video.duration=200;video.emit('loadedmetadata');assert.equal(video.currentTime,123,'source failover retains position');
latestHls.emit('error',{fatal:true,type:'other'});await new Promise(resolve=>setImmediate(resolve));
video=get('player').children[0];video.duration=200;video.emit('loadedmetadata');assert.equal(video.currentTime,123,'provider failover retains position');assert.deepEqual(resolveCalls[1],['bowler'],'failed provider excluded');
get('player-lock').click();assert.equal(video.controls,false);get('player-lock').click();assert.equal(video.controls,true);
get('seek-forward').click();assert.equal(video.currentTime,133);
video.emit('ended');assert.equal(get('next-episode-prompt').hidden,false);assert.deepEqual(progress.at(-1),[200,200]);
context.DirectPlayer.stop();assert.equal(get('player-toolbar').hidden,true);assert.equal(get('next-episode-prompt').hidden,true);
// Automatic subtitles prioritize latino; they survive source replacement.
preferences.autoSubtitles=true;preferences.subtitle='es-419';context.OpenSubtitleSearch={search:async()=>({candidates:[],title:{title:'Prueba'},subtitles:[{url:'https://sub.test/es',lang:'es',label:'Español'},{url:'https://sub.test/lat',lang:'es',label:'Español latino'}]})};
await context.DirectPlayer.play({id:'1',type:'movie',title:'Prueba'}, {season:1,episode:1},0,()=>{});await new Promise(resolve=>setImmediate(resolve));
video=get('player').children[0];assert.equal(get('subtitle-select').value,'1');assert.equal(video.track.cues[0].text,'Hola');
video.currentTime=30;get('source-select').value='1';get('source-select').onchange();video=get('player').children[0];assert.equal(video.track.cues[0].text,'Hola','captions retained on source switch');
get('subtitle-offset').value=2;get('subtitle-rate').value=104;get('subtitle-rate').oninput();assert.equal(video.track.cues[0].startTime,3.04,'rate applies to original subtitle times');get('subtitle-offset').value=0;get('subtitle-rate').value=100;get('subtitle-rate').oninput();assert.equal(video.track.cues[0].startTime,1,'reset does not accumulate timing changes');
context.DirectPlayer.stop();
// A late source resolution must not resurrect a closed player.
const savedResolve=context.NativeSources.resolve;let finish;context.NativeSources.resolve=()=>new Promise(r=>finish=r);const pending=context.DirectPlayer.play({id:'2',type:'movie'}, {season:1,episode:1},0,()=>{});context.DirectPlayer.stop();finish({provider:'bowler',sources:[{url:'https://video.test/late'}]});await pending;assert.equal(get('player-toolbar').hidden,true);
context.NativeSources.resolve=savedResolve;preferences.autoSubtitles=false;await context.DirectPlayer.play({id:'5',type:'movie',title:'Idioma'}, {season:1,episode:1},200,()=>{});video=get('player').children[0];video.duration=600;video.emit('loadedmetadata');latestHls.audioTracks=[{lang:'ru'}];latestHls.emit('manifest');const replacement=get('player').children[0];assert.notEqual(replacement,video,'wrong runtime audio changes source before autoplay');replacement.duration=600;replacement.emit('loadedmetadata');assert.equal(replacement.currentTime,200,'audio rejection retains minute');latestHls.emit('manifest');get('wrong-audio').click();await new Promise(r=>setImmediate(r));const another=get('player').children[0];assert.notEqual(another,replacement,'wrong-audio button advances provider');another.duration=600;another.emit('loadedmetadata');assert.equal(another.currentTime,200);context.DirectPlayer.stop();
context.NativeSources.resolve=async()=>({provider:'bowler',needsAudioChoice:true,checkedProviders:['bowler'],sources:[{url:'https://video.test/russian',type:'hls',audioRank:3,audioCode:'ru',audioLabel:'Ruso'}],subtitles:[]});await context.DirectPlayer.play({id:'6',type:'movie',title:'Sin español'}, {season:1,episode:1},150,()=>{});assert.equal(get('audio-choice').hidden,false);assert.equal(get('player-toolbar').hidden,true,'fallback does not mount before consent');get('audio-choice-accept').click();video=get('player').children[0];video.duration=600;video.emit('loadedmetadata');latestHls.audioTracks=[{lang:'ru'}];latestHls.emit('manifest');assert.equal(video.currentTime,150);assert.equal(video.attrs['data-audio-pending'],'false');context.DirectPlayer.stop();
preferences.audioPreference='en';context.NativeSources.resolve=async()=>({provider:'miner',sources:[{url:'https://video.test/en',type:'hls',audioRank:0,audioCode:'en',audioLabel:'Inglés'}],subtitles:[]});await context.DirectPlayer.play({id:'7',type:'movie',title:'English'}, {season:1,episode:1},0,()=>{});latestHls.audioTracks=[{lang:'hi'},{lang:'en-US'}];latestHls.emit('manifest');assert.equal(latestHls.audioTrack,1,'English selected over Hindi');assert.equal(get('player').children[0].attrs['data-audio-pending'],'false');context.DirectPlayer.stop();
console.log('Passed: source and provider failover, resume, quality/audio preferences, captions, lock, next episode, stale-result cancellation.');
