import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
import {database} from './d1-fixture.mjs';
import {accountRoute} from '../server/account.js';
const {env,sqlite,user}=await database();await user('alice','alice');await user('bob','bob');
const source=await readFile(new URL('../web/account-sync.js',import.meta.url),'utf8');
class Element{
 constructor(){this.nodes=new Map();this.hidden=false;this.open=false;this.listeners={};this.elements={username:{value:''},password:{value:''}}}
 querySelector(selector){if(!this.nodes.has(selector))this.nodes.set(selector,new Element());return this.nodes.get(selector)}
 append(){}addEventListener(name,fn){this.listeners[name]=fn}set innerHTML(value){}get innerHTML(){return ''}showModal(){this.open=true}close(){this.open=false}reset(){}
}
async function browser(username,storage=new Map(),enabled=true,validSession=true){
 const login=await accountRoute(new Request('https://test/api/account/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({username,password:'test password with sufficient length'})}),env);assert.equal(login.status,200);
 let cookie=validSession?login.headers.get('Set-Cookie').split(';')[0]:'',offline=false;const events=new EventTarget(),timers=new Map();let id=0;
 const context={window:null,document:{hidden:false,body:new Element(),createElement:()=>new Element(),querySelector:()=>new Element()},crypto,Event,TextEncoder,AbortSignal,Date,JSON,Object,Map,Set,console,
  localStorage:{getItem:key=>storage.get(key)||null,setItem:(key,value)=>storage.set(key,value)},
  setTimeout(fn){timers.set(++id,fn);return id},clearTimeout(key){timers.delete(key)},setInterval(){},
  addEventListener:(...args)=>events.addEventListener(...args),dispatchEvent:(...args)=>events.dispatchEvent(...args),
  fetch:async(path,options={})=>{
   if(offline&&path.endsWith('library'))throw Error('offline');
   const response=await accountRoute(new Request('https://test'+path,{...options,headers:{...options.headers,Cookie:cookie}}),enabled?env:{});
   if(response.headers.has('Set-Cookie'))cookie=response.headers.get('Set-Cookie').split(';')[0];return response;
  }};context.window=context;vm.createContext(context);vm.runInContext(source,context);await context.FxAccount.ready;
 return {account:context.FxAccount,storage,offline:value=>offline=value};
}
const legacy=new Map([['fran-cinema-favorites',JSON.stringify({'movie:9':{id:'9',type:'movie',title:'Legacy'}})]]);
const a=await browser('alice',legacy),b=await browser('alice'),other=await browser('bob',legacy);
const favorites='fran-cinema-favorites',history='fran-cinema-history',watched='frangaflix-watched';
assert.equal(a.account.mode,'account');assert.equal(Object.keys(a.account.read(favorites)).length,0,'legacy data is never silently assigned to a new account');
a.account.importLocal();await a.account.flush();await b.account.flush();assert.equal(b.account.read(favorites)['movie:9'].title,'Legacy');
a.account.save(history,{'tv:1':{id:'1',type:'tv',title:'Series',season:2,episode:3,time:123,duration:1200,updated:Date.now()}});await a.account.flush();await b.account.flush();assert.equal(b.account.read(history)['tv:1'].time,123,'resume position syncs between devices');
a.account.save(watched,{'tv:1:2:3':{season:2,episode:3,updated:Date.now()}});await a.account.flush();await b.account.flush();assert.equal(b.account.read(watched)['tv:1:2:3'].episode,3);
assert.equal(Object.keys(other.account.read(history)).length,0,'shared-browser accounts remain isolated');
// Queued offline edits survive a reload, without importing other accounts' caches.
a.offline(true);a.account.save(favorites,{});await a.account.flush();const reload=await browser('alice',legacy);await reload.account.flush();await b.account.flush();assert.equal(Object.keys(b.account.read(favorites)).length,0);
// A stale device cannot re-create something removed on another device.
b.offline(true);b.account.save(favorites,{'movie:9':{id:'9',type:'movie',title:'Stale'}});
reload.account.save(favorites,{'movie:9':{id:'9',type:'movie',title:'Current'}});await reload.account.flush();reload.account.save(favorites,{});await reload.account.flush();b.offline(false);await b.account.flush();assert.equal(Object.keys(b.account.read(favorites)).length,0,'conflicting stale edit yields to remote tombstone');
// Returned state must be detached, because app.js mutates history in place.
const detached=reload.account.read(history);detached['tv:1'].time=444;reload.account.save(history,detached);await reload.account.flush();await b.account.flush();assert.equal(b.account.read(history)['tv:1'].time,444,'in-place playback updates are saved');
assert.equal(JSON.parse(legacy.get(favorites))['movie:9'].title,'Legacy','original local data remains recoverable');
const locked=await browser('alice',legacy,true,false);assert.equal(locked.account.mode,'locked');assert.equal(Object.keys(locked.account.read(favorites)).length,0,'logged-out UI never shows a previous account');
const local=await browser('alice',legacy,false);assert.equal(local.account.mode,'local');assert.equal(local.account.read(favorites)['movie:9'].title,'Legacy','disabled accounts preserve the original local workflow');
assert.ok(!JSON.stringify([...legacy]).includes('test password with sufficient length'),'credentials never enter persistent library storage');
sqlite.close();
console.log('Passed sync: two-device list/progress/episodes, account isolation, explicit import, offline reload, conflicts/deletions and mutable playback state.');
