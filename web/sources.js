'use strict';
window.NativeSources=(()=>{
 const API='/api/frame';
 const names={bowler:'Bowler XVIII',super_barbarian:'Super Barbarian XVI',headhunter:'Headhunter XXXI',valkyrie:'Valkyrie VI',miner:'Miner XIX',hog_rider:'Hog Rider XI',lavahound:'Lava Hound XII'};
 let catalogPromise=null, catalogExpires=0;
 async function providers(parent){
  if(parent?.aborted)throw parent.reason;
  if(!catalogPromise||Date.now()>catalogExpires){
   catalogExpires=Date.now()+300000;
   catalogPromise=(async()=>{
    try{
     const r=await fetch(API+'/providers',{signal:AbortSignal.timeout(10000)});
     if(!r.ok)throw Error('Catálogo HTTP '+r.status);
     const data=await r.json();
     const list=(data.providers||[]).filter(p=>p.category==='movie_tv'&&p.status==='available'&&/^[a-z0-9_]{1,50}$/.test(p.id));
     if(!list.length)throw Error('Catálogo vacío');
     // El catálogo puede omitir temporalmente un proveedor que aún entrega fuentes.
     const known=Object.entries(names).map(([id,name])=>({id,name}));
     const unique=[...new Map([...known,...list.map(p=>({id:p.id,name:String(p.name||p.id).slice(0,100)}))].map(p=>[p.id,p])).values()];
     for(const p of unique)names[p.id]=p.name;
     return unique;
    }catch{return Object.entries(names).map(([id,name])=>({id,name}))}
   })();
  }
  const result=await catalogPromise;
  if(parent?.aborted)throw parent.reason;
  return result;
 }
 function url(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password?u.href:''}catch{return ''}}
 function invalid(message){const error=Error(message);error.invalidContent=true;return error}
 function signal(parent,ms){return AbortSignal.any([parent,AbortSignal.timeout(ms)])}
 function kind(source){if(['mp4','file'].includes(String(source.type).toLowerCase()))return 'mp4';if(String(source.type).toLowerCase()==='hls')return 'hls';return /\.mp4(?:[?#]|$)/i.test(source.url)?'mp4':'hls'}
 async function playlist(address,parent){const r=await fetch(address,{signal:signal(parent,10000)});if(!r.ok)throw Error('HTTP '+r.status);const text=await r.text();if(!text.trimStart().startsWith('#EXTM3U')||text.length>2000000)throw invalid('La respuesta no es una lista HLS');return text}
 function firstURI(text,base){const line=text.split(/\r?\n/).map(l=>l.trim()).find(l=>l&&!l.startsWith('#'));if(!line)throw invalid('Lista HLS vacía');return url(new URL(line,base).href)}
 function mediaBytes(bytes){if(bytes.length<12)return false;const marker=String.fromCharCode(...bytes.slice(4,8));return bytes[0]===0x47&&bytes[188]===0x47&&bytes[376]===0x47||['ftyp','styp','moof','sidx'].includes(marker)||bytes[0]===0xff&&(bytes[1]&0xf6)===0xf0||bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3}
 async function sample(address,parent,encrypted=false){let r;try{r=await fetch(address,{headers:{Range:'bytes=0-4095'},signal:signal(parent,7000)})}catch{if(parent.aborted)throw parent.reason}if(!r?.ok){await r?.body?.cancel().catch(()=>{});r=await fetch(address,{signal:signal(parent,7000)})}if(!r.ok)throw Error('Fragmento HTTP '+r.status);const reader=r.body?.getReader();if(!reader)throw Error('Sin fragmentos');let bytes=new Uint8Array(0);try{while(bytes.length<512){const next=await reader.read();if(next.done)break;const combined=new Uint8Array(bytes.length+next.value.length);combined.set(bytes);combined.set(next.value,bytes.length);bytes=combined}}finally{await reader.cancel().catch(()=>{})}if(encrypted){const text=new TextDecoder().decode(bytes.slice(0,100));if(bytes.length<16||/^\s*(?:<|\{)/.test(text))throw invalid('Fragmento inválido')}else if(!mediaBytes(bytes)){const text=new TextDecoder().decode(bytes.slice(0,100));if(/^\s*(?:<!doctype|<html|<body|\{)/i.test(text))throw invalid('La fuente devolvió una página o un error');throw Error('Formato no identificado por la comprobación previa')}}
 function variantURIs(text,base){
  const lines=text.split(/\r?\n/),result=[];
  for(let i=0;i<lines.length;i++)if(lines[i].startsWith('#EXT-X-STREAM-INF:')){
   const attrs=FxAudio.attributes(lines[i]),height=Number((attrs.RESOLUTION||'').split('x')[1])||0;
   const next=lines.slice(i+1).find(l=>l.trim()&&!l.startsWith('#'));
   if(next){const address=url(new URL(next.trim(),base).href);if(address)result.push({address,height,group:attrs.AUDIO||''})}
  }
  return result.sort((a,b)=>a.height-b.height);
 }
 async function probe(source,parent,original=''){
  const begin=Date.now(),preference=window.FxPreferences?.get('audioPreference')||'en',type=kind(source);
  if(type==='mp4'){await sample(source.url,parent);return FxAudio.annotate({...source,type,verified:true,probeMs:Date.now()-begin},[],[],preference,original)}
  const master=await playlist(source.url,parent),info=FxAudio.manifest(master);
  const variants=variantURIs(master,source.url);
  let lastError=Error('Sin fragmentos');
  for(const variant of (variants.length?variants:[{address:source.url}]).slice(0,3)){
   try{
    let base=variant.address,text=variants.length?await playlist(base,parent):master;
    for(let depth=0;text.includes('#EXT-X-STREAM-INF')&&depth<2;depth++){base=firstURI(text,base);text=await playlist(base,parent)}
    if(!text.includes('#EXTINF:')&&!text.includes('#EXT-X-MAP:'))throw Error('Sin fragmentos');
    const map=text.match(/#EXT-X-MAP:[^\n]*URI="([^"]+)"/);
    const address=map?url(new URL(map[1],base).href):firstURI(text,base);
    const encrypted=!map&&/#EXT-X-KEY:METHOD=(?!NONE)/.test(text);
    await sample(address,parent,encrypted);
    const groups=new Set(info.variants.map(v=>v.group).filter(Boolean));const tracks=groups.size?info.tracks.filter(t=>groups.has(t.group)):info.tracks;
    // Conservar la lista maestra mantiene las pistas de audio externas.
    return FxAudio.annotate({...source,verifiedVariant:base,type,verified:true,probeMs:Date.now()-begin},tracks,info.variants,preference,original);
   }catch(error){if(parent.aborted)throw parent.reason;lastError=error}
  }
  lastError.audioTracks=info.tracks;lastError.variants=info.variants;throw lastError;
 }
 async function usable(data,parent,original='',rejected=new Set()){
  if(parent.aborted)throw parent.reason;
  // El reproductor comprueba la reproducción real. No descartamos por un fetch
  // previo ni por audio ausente, desconocido o distinto de la preferencia.
  const sources=(data.sources||[]).map(s=>({...s,url:url(s.url)})).filter(s=>s.url&&!rejected.has(s.url)).map(s=>FxAudio.annotate({...s,type:kind(s),verified:false,verification:'player'},[],[],window.FxPreferences?.get('audioPreference')||'en',original));
  return {sources,error:null,offered:sources.length};
 }
 async function backend(media,episode,provider,parent){const query=new URLSearchParams({id:media.id,type:media.type,season:episode.season,episode:episode.episode,provider,title:media.title||'',year:media.year||''});const r=await fetch(API+'/stream?'+query,{signal:signal(parent,20000)});if(!r.ok)throw Error('Consulta HTTP '+r.status);const data=await r.json();if(!data.success)throw Error('Sin fuentes');return data}
 function decode64(text){const s=text.replace(/-/g,'+').replace(/_/g,'/');return Uint8Array.from(atob(s.padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0))}
 async function freshCineJoy(media,episode,parent){const all=[];for(const server of ['Nebula','Solara']){if(parent.aborted)throw parent.reason;try{const query=new URLSearchParams({title:'movie',type:media.type==='tv'?'series':'movie',year:'',imdb:'',tmdb:media.id,server});if(media.type==='tv'){query.set('season',episode.season);query.set('episode',episode.episode)}const target='https://api.wing.st/?'+query;const enc=await fetch('https://enc-dec.app/api/enc-cinejoy?url='+encodeURIComponent(target),{signal:signal(parent,15000)});if(!enc.ok)continue;const session=(await enc.json()).result;if(!session?.data||!session.state?.responseKey||!session.state?.aad)continue;const r=await fetch('https://api.wing.st/g',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:decode64(session.data),signal:signal(parent,15000)});if(!r.ok)continue;const bytes=new Uint8Array(await r.arrayBuffer());if(bytes.length<29)continue;const key=await crypto.subtle.importKey('raw',decode64(session.state.responseKey),'AES-GCM',false,['decrypt']);const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:decode64(session.state.aad)},key,bytes.slice(12));const index=JSON.parse(new TextDecoder().decode(plain));for(const entry of index.data?.stream||index.stream||[]){const wrap=original=>{const address=url(original);if(!address)return '';return 'https://spatula.hybrows.workers.dev/?'+new URLSearchParams({url:address,ref:'https://cinejoy.pk/',origin:'https://cinejoy.pk'})};if(entry.type==='hls'&&entry.playlist)all.push({url:wrap(entry.playlist),type:'hls',quality:'Auto',server:'CineJoy · '+server+' · consulta actualizada'});if(entry.type==='file')for(const [quality,s] of Object.entries(entry.qualities||{})){if(s.url)all.push({url:wrap(s.url),type:'mp4',quality,server:'CineJoy · '+server})}}if(all.length)break}catch{if(parent.aborted)throw parent.reason}}return {success:!!all.length,provider:'super_barbarian',sources:all,subtitles:[]}}
 async function resolve(media,episode,selected,parent,onStatus,excluded=new Set(),rejected=new Set()){
 const registered=selected?[selected]:(await providers(parent)).map(p=>p.id);const providerIDs=(window.FxSourceHealth?.order(registered)||registered).filter(p=>!excluded.has(p));const candidates=[],diagnostics=[];const original=media.language||window.FxMetadata?.get(media)?.language||'';let finished=0;
 async function inspect(provider){
  const child=signal(parent,45000);onStatus('Revisando video y audio de '+(names[provider]||provider)+'…');
  let data,sources=[],error=null,offered=0;
  try{data=await backend(media,episode,provider,child);const result=await usable(data,child,original,rejected);({sources,error,offered}=result)}catch(e){if(parent.aborted)throw parent.reason;error=e}
  if(!sources.length&&provider==='super_barbarian'&&!child.aborted){try{const fresh=await freshCineJoy(media,episode,child);const result=await usable(fresh,child,original,rejected);sources=result.sources;if(sources.length)data={...fresh,subtitles:data?.subtitles||[]}}catch(e){if(parent.aborted)throw parent.reason;error=e}}
  if(sources.length)for(const source of sources)candidates.push({...source,provider,providerName:names[provider]||provider,sourceSubtitles:data?.subtitles||[]});else window.FxSourceHealth?.record(provider,false);
  const message=sources.length?sources.length+' fuentes para probar · '+[...new Set(sources.map(s=>s.audioLabel))].join(', '):child.aborted?'Tiempo de espera agotado':error instanceof TypeError?'No se pudo conectar desde este navegador':error?.message||(!offered?'No devolvió fuentes para este título':'Sin video comprobable');
  diagnostics.push({provider,name:names[provider]||provider,count:sources.length,message});
  finished++;onStatus('Comprobados '+finished+' / '+providerIDs.length+' proveedores · '+candidates.length+' fuentes encontradas. Buscando el audio preferido…',diagnostics);
 }
 for(let i=0;i<providerIDs.length;i+=3){await Promise.allSettled(providerIDs.slice(i,i+3).map(inspect));if(parent.aborted)throw parent.reason}

 if(!candidates.length){const error=Error('Los proveedores no devolvieron fuentes');error.diagnostics=diagnostics;throw error}const sorted=FxAudio.sort(candidates),best=sorted[0];return {success:true,provider:best.provider,sources:sorted,subtitles:best.sourceSubtitles,needsAudioChoice:false,checkedProviders:providerIDs,diagnostics};
 }
 return {resolve,probe,kind,mediaBytes,providers};
})();
