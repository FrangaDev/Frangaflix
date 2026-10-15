import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const app=await readFile(new URL('../web/app.js',import.meta.url),'utf8');
const code=app.slice(app.indexOf('async function search('),app.indexOf("$('search-form').onsubmit"));
for(const origin of ['detail','watch']){
 let route=origin,navigations=0,closed=0,scrolled=0,complete;
 const nodes={query:{value:'Matrix'},more:{disabled:false},content:{replaceChildren(){}},heading:{}};
 const context={request:0,searchTerm:'',page:1,totalPages:1,results:[],view:'home',favorites:{},$:id=>nodes[id],routeState:()=>({kind:route}),setRoute:path=>{assert.equal(path,'/');route='home';navigations++},applyRoute:()=>{closed++},window:{scrollTo:()=>scrolled++},notice(){},render(){assert.equal(route,'home')},normalize:m=>m,key:m=>m.id,api:()=>new Promise(r=>complete=r)};
 vm.createContext(context);vm.runInContext(code,context);
 const pending=context.search();assert.equal(navigations,1);assert.equal(closed,1,'leave detail/watch before awaiting results');assert.equal(scrolled,1);
 complete({results:[{id:'1',title:'Matrix'}],totalPages:2});await pending;assert.equal(context.results[0].title,'Matrix');assert.equal(nodes.more.disabled,false);
 context.api=async()=>({results:[{id:'2',title:'Matrix 2'}],totalPages:2});await context.search(true);assert.equal(navigations,1,'pagination does not close/reset again');assert.equal(context.results.length,2);
 route=origin;context.api=async()=>{throw Error('offline')};await context.search();assert.equal(route,'home','errors remain visible outside hidden detail route');assert.match(nodes.heading.textContent,/Matrix/);
 route=origin;context.render=()=>{};nodes.query.value=' ';await context.search();assert.equal(route,origin,'empty query does not exit playback');
}
console.log('Passed: search leaves title/playback routes before loading, pagination, visible errors and empty queries.');

// A delayed deep-link lookup must not reopen a title after navigating to search.
let resolveLookup,opened=0;
const routeContext={routeGeneration:0,routeState:()=>({kind:'detail',type:'movie',id:'1'}),knownMedia:()=>null,api:()=>new Promise(resolve=>resolveLookup=resolve),normalize:item=>item,openDetail:()=>opened++,routeClasses(){},notice(){},setRoute(){},document:{title:''}};
vm.createContext(routeContext);vm.runInContext(app.slice(app.indexOf('async function applyRoute('),app.indexOf('function stop()')),routeContext);
const lookup=routeContext.applyRoute();routeContext.routeGeneration++;resolveLookup({results:[{id:'1',type:'movie'}]});await lookup;assert.equal(opened,0,'stale route lookup cannot hide search results');

// Signing in while a watch URL is open must start playback once; ordinary sync must not restart it.
let starts=0;const controls=new Map();const control=id=>{if(!controls.has(id))controls.set(id,{hidden:true,disabled:true});return controls.get(id)};
const playbackContext={window:{FxAccount:{mode:'account'}},libraryMode:'locked',selected:{type:'movie'},read:()=>({}),render(){},favoriteLabel(){},renderEpisodes(){},stop(){control('player-shell').hidden=true},$:control,routeState:()=>({kind:'watch'}),play(){starts++;control('player-shell').hidden=false}};
vm.createContext(playbackContext);vm.runInContext(app.slice(app.indexOf('function refreshLibrary('),app.indexOf("window.addEventListener('frangaflix:library-updated'")),playbackContext);
playbackContext.refreshLibrary();assert.equal(starts,1);playbackContext.refreshLibrary();assert.equal(starts,1,'routine synchronization does not restart video');
playbackContext.window.FxAccount.mode='locked';playbackContext.refreshLibrary();assert.equal(control('player-shell').hidden,true);assert.equal(control('play').disabled,true);
playbackContext.window.FxAccount.mode='account';playbackContext.refreshLibrary();assert.equal(starts,2,'sign-in restores a previously locked watch URL');
