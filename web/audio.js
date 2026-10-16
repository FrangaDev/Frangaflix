'use strict';
window.FxAudio=(()=>{
 const aliases={spa:'es',spanish:'es',espanol:'es',castellano:'es',latino:'es',eng:'en',english:'en',ingles:'en',jpn:'ja',japanese:'ja',japones:'ja',fra:'fr',fre:'fr',french:'fr',frances:'fr',por:'pt',portuguese:'pt',portugues:'pt',deu:'de',ger:'de',german:'de',aleman:'de',ita:'it',italian:'it',italiano:'it',kor:'ko',korean:'ko',coreano:'ko',hin:'hi',hindi:'hi',ara:'ar',arabic:'ar',arabe:'ar',tur:'tr',turkish:'tr',turco:'tr',nld:'nl',dut:'nl',dutch:'nl',pol:'pl',polish:'pl',polaco:'pl',rus:'ru',russian:'ru',ruso:'ru',zho:'zh',chi:'zh',chinese:'zh',chino:'zh'};
 const names={es:'Español',en:'Inglés',ja:'Japonés',fr:'Francés',pt:'Portugués',de:'Alemán',it:'Italiano',ko:'Coreano',ru:'Ruso',zh:'Chino'};
 function code(value){const raw=String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();if(/^[a-z]{2}(?:[-_][a-z0-9]+)*$/.test(raw)&&!['un','xx'].includes(raw))return raw.slice(0,2);for(const word of raw.split(/[^a-z]+/))if(aliases[word])return aliases[word];return ''}
 const language=track=>code(track.lang||track.language||track.label||track.name);
 const original=media=>code(media?.original_language)||code(media?.language)||code(window.FxMetadata?.get?.(media)?.language);
 const name=value=>names[code(value)]||String(value||'Idioma no informado');
 function label(track,index,media){const lang=language(track),title=track.name||track.label,base=lang?name(lang):title||'Pista '+(index+1);return base+(title&&code(title)!==lang?' · '+title:'')+(lang&&lang===original(media)?' · Original':'')}
 function choose(tracks,media,manual,current=0){if(!tracks.length)return -1;if(manual){if(!manual.language&&!manual.name&&Number.isInteger(manual.index)&&tracks[manual.index])return manual.index;const exact=tracks.findIndex(t=>language(t)===manual.language&&(t.name||t.label||'')===manual.name);if(exact>=0)return exact;const same=tracks.findIndex(t=>manual.language&&language(t)===manual.language);if(same>=0)return same}const wanted=original(media);const found=tracks.findIndex(t=>wanted&&language(t)===wanted&&!/commentary|comentario|descrip|narrat/i.test([t.name,t.label,t.kind].join(' ')));if(found>=0)return found;const declared=tracks.findIndex(t=>t.default===true||t.enabled===true);return declared>=0?declared:current>=0&&current<tracks.length?current:0}
 function sourceLanguage(source){return code(source?.language||source?.lang||source?.audioLanguage||source?.audio_language||source?.audioLang)}
 function sourceRank(source,media){const wanted=original(media),actual=sourceLanguage(source);return !wanted?1:actual===wanted?0:!actual?1:2}
 return {code,language,original,name,label,choose,sourceLanguage,sourceRank};
})();
