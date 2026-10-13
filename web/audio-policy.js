'use strict';
window.FxAudio=(()=>{
 const clean=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
 function describe(track={}){
  const lang=clean(track.lang||track.language||track.audioLanguage||''),name=clean(track.name||track.label||lang),base=lang.split(/[-_]/)[0];
  const spanish=['es','spa','esp'].includes(base)||((!lang||lang==='und'||lang==='unknown'||!/^[a-z]{2,3}(?:[-_].*)?$/.test(lang))&&/\b(spanish|espanol|castellano|latino|latam)\b/.test(name));
  if(spanish){if(/^es[-_](419|mx|ar|cl|co|pe|ve|uy|ec|bo|py|gt|cr|pa|do|hn|ni|sv)\b/.test(lang)||/latino|latin american|latam|mexic/.test(name))return {code:'es-419',label:'Español latino',rank:0};if(/^es[-_]es\b/.test(lang)||/castellano|spain|espana|castilian/.test(name))return {code:'es-ES',label:'Español de España',rank:1};return {code:'es',label:'Español · región sin identificar',rank:2}}
  const names={en:'Inglés',eng:'Inglés',ru:'Ruso',rus:'Ruso',fr:'Francés',fra:'Francés',fre:'Francés',de:'Alemán',deu:'Alemán',ger:'Alemán',pt:'Portugués',por:'Portugués',ja:'Japonés',jpn:'Japonés',ko:'Coreano',kor:'Coreano',hi:'Hindi',hin:'Hindi',zh:'Chino',zho:'Chino',chi:'Chino',it:'Italiano',ita:'Italiano'};
  if(names[base])return {code:({eng:'en',rus:'ru',fra:'fr',fre:'fr',deu:'de',ger:'de',por:'pt',jpn:'ja',kor:'ko',hin:'hi',zho:'zh',chi:'zh',ita:'it'})[base]||base,label:names[base],rank:3};
  if(base&&base!=='und'&&base!=='unknown'&&/^[a-z]{2,3}$/.test(base))return {code:base,label:'Audio: '+lang,rank:3};
  for(const [pattern,code,label] of [[/english|ingles/,'en','Inglés'],[/russian|ruso/,'ru','Ruso'],[/french|frances/,'fr','Francés'],[/japanese|japones/,'ja','Japonés'],[/hindi/,'hi','Hindi']])if(pattern.test(name))return {code,label,rank:3};
  return {code:'und',label:'Audio sin identificar',rank:4};
 }
 function rank(track,preference='en',original=''){const d=describe(track);if(preference==='en')return d.code==='en'?0:d.code==='und'?4:3;if(preference==='any')return d.rank===4?4:0;if(preference==='original'){const code=describe({lang:original,name:original}).code.split('-')[0];return code!=='und'&&d.code.split('-')[0]===code?0:d.rank===4?4:3}if(preference==='es-ES'){if(d.code==='es-ES')return 0;if(d.code==='es-419')return 1}return d.rank}
 function choose(tracks,preference='en',original=''){return tracks.map((track,index)=>({track,index,...describe(track),rank:rank(track,preference,original)})).sort((a,b)=>a.rank-b.rank)[0]||{index:-1,code:'und',label:'Audio sin identificar',rank:4}}
 function attributes(text){const attrs={};for(const m of text.matchAll(/([A-Z0-9-]+)=(?:"([^"]*)"|([^,\s]+))/g))attrs[m[1]]=m[2]??m[3];return attrs}
 function manifest(text){const tracks=[],variants=[];const lines=text.split(/\r?\n/);for(let i=0;i<lines.length;i++){const line=lines[i];if(line.startsWith('#EXT-X-MEDIA:')){const a=attributes(line.slice(13));if(a.TYPE==='AUDIO')tracks.push({lang:a.LANGUAGE||'',name:a.NAME||'',group:a['GROUP-ID']||'',uri:a.URI||'',default:a.DEFAULT==='YES'})}if(line.startsWith('#EXT-X-STREAM-INF:')){const a=attributes(line.slice(18)),r=(a.RESOLUTION||'').split('x').map(Number);variants.push({width:r[0]||0,height:r[1]||0,group:a.AUDIO||''})}}return {tracks,variants}}
 function sourceTracks(source){if(Array.isArray(source.audioTracks))return source.audioTracks;if(Array.isArray(source.audioLanguages))return source.audioLanguages.map(lang=>({lang}));const lang=source.audioLanguage||source.audio_language||source.audioLang||source.language||source.lang;return lang?[{lang}]:[]}
 function annotate(source,tracks=[],variants=[],preference='en',original=''){const available=tracks.length?tracks:sourceTracks(source),best=choose(available,preference,original);return {...source,audioTracks:available,audioRank:best.rank,audioLabel:best.label,audioCode:best.code,originalMatch:describe({lang:original,name:original}).code!=='und'&&describe({lang:original,name:original}).code.split('-')[0]===best.code.split('-')[0],maxHeight:Math.max(0,...variants.map(v=>v.height||0)),originalLanguage:original}}
 function sort(sources){return [...sources].sort((a,b)=>(a.audioRank??4)-(b.audioRank??4)||Number(!!b.originalMatch)-Number(!!a.originalMatch)||Math.floor((a.probeMs||0)/3000)-Math.floor((b.probeMs||0)/3000)||(b.maxHeight||0)-(a.maxHeight||0))}
 return {describe,rank,choose,attributes,manifest,sourceTracks,annotate,sort};
})();
