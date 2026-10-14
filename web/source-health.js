'use strict';
window.FxSourceHealth = (() => {
  const storage='frangaflix-source-health-v4', defaults=['miner','valkyrie','headhunter','barbarian','super_barbarian','electro_wizard','super_pekka','pekka','golem','lavahound','super_dragon','archer','goblin','wizard','witch','dragon','mini_pekka','giant','wall_breaker','yeti','hog_rider','ice_golem','bowler'];
  function read(){try{return JSON.parse(localStorage.getItem(storage))||{}}catch{return {}}}
  function record(provider,ok){
    if(!/^[a-z0-9_]{1,50}$/.test(provider||''))return;
    const data=read(), old=data[provider]||{};
    data[provider]={success:(old.success||0)+(ok?1:0),failure:(old.failure||0)+(ok?0:1),lastSuccess:ok?Date.now():old.lastSuccess||0,lastFailure:ok?old.lastFailure||0:Date.now()};
    try{localStorage.setItem(storage,JSON.stringify(data))}catch{}
  }
  function order(providers=defaults){
    const data=read(),now=Date.now();
    const score=p=>{const h=data[p]||{};const cooldown=h.lastFailure>0&&h.lastFailure>=h.lastSuccess&&now-h.lastFailure<600000;return (cooldown?-100:0)+Math.min(h.success||0,20)*2-Math.min(h.failure||0,20)};
    return [...providers].sort((a,b)=>score(b)-score(a));
  }
  return {record,order,read};
})();
