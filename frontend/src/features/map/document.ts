import { LEAFLET_CSS, LEAFLET_JS } from './leaflet-bundle';
import { TYPE_COLOR } from './types';

/** Mamburao, Occidental Mindoro. */
const CENTER = [13.2233, 120.596];

const SYMBOLS = {
  catch_area: 'M3 10c2 0 2-1.6 4-1.6S9 10 11 10s2-1.6 4-1.6S17 10 19 10M3 14.5c2 0 2-1.6 4-1.6s2 1.6 4 1.6 2-1.6 4-1.6 2 1.6 4 1.6',
  landing_site: 'M11 6.4v12M11 6.4a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4ZM4.6 12c0 4 2.6 6.4 6.4 6.4s6.4-2.4 6.4-6.4M7.8 9.4h6.4',
  storage: 'M3.5 18.5V8.2L11 4l7.5 4.2v10.3M7.2 18.5v-6.6h7.6v6.6M7.2 15.2h7.6',
  delivery_destination: 'M4 9.2 5.4 4.5h11.2L18 9.2M4 9.2a2.3 2.3 0 0 0 4.6 0 2.4 2.4 0 0 0 4.8 0 2.3 2.3 0 0 0 4.6 0M5.4 12v6.5h11.2V12',
};

/**
 * One Leaflet page used on every platform: in a frame in browsers, in a WebView on devices.
 *
 * Background tiles that were seen before are kept for up to 30 days and shown without internet.
 * Areas never opened while online stay blank. Markers and coordinates always work, because they
 * come from the local database. OpenStreetMap does not allow downloading whole areas in advance.
 */
export const MAP_HTML = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"><meta name="referrer" content="strict-origin-when-cross-origin"><style>${LEAFLET_CSS}
html,body,#map{height:100%;margin:0;background:#dfe8ef;font-family:"Public Sans",system-ui,sans-serif}
.pin{position:relative;width:34px;height:42px}.pin svg{display:block;filter:drop-shadow(0 1px 2px rgba(7,31,56,.4))}
.tag{position:absolute;left:50%;top:43px;transform:translateX(-50%);white-space:nowrap;background:#fff;color:#12263a;font-size:11px;font-weight:600;line-height:16px;padding:0 5px;border-radius:4px;border:1px solid #aebcca}
.alert{position:absolute;right:-3px;top:-3px;width:14px;height:14px;border-radius:50%;background:#cf3a31;border:2px solid #fff;box-sizing:border-box}
.on{z-index:900!important}.on svg{filter:drop-shadow(0 0 0 #0b2a4a) drop-shadow(0 0 5px #0b2a4a)}
.leaflet-tooltip{font:600 13px "Public Sans",system-ui,sans-serif;color:#12263a;border-radius:6px}
.leaflet-bar a{width:36px;height:36px;line-height:36px;font-size:19px;color:#0b2a4a}.leaflet-control-attribution{font-size:11px}
</style></head><body><div id="map"></div><script>${LEAFLET_JS}</script><script>(function(){
var COLORS=${JSON.stringify(TYPE_COLOR)},SYMBOLS=${JSON.stringify(SYMBOLS)},DARK={landing_site:1,storage:1},KEEP=30*864e5,LIMIT=1500;
var send=function(m){var s=JSON.stringify(m);if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(s);else parent.postMessage(s,location.origin==='null'?'*':location.origin)};
var map=L.map('map',{zoomControl:false,minZoom:5,maxZoom:18}).setView(${JSON.stringify(CENTER)},12);L.control.zoom({position:'bottomright'}).addTo(map);map.attributionControl.setPrefix(false);
var area=null,touched=false;function fit(){if(area)map.fitBounds(area,{maxZoom:15,animate:false,paddingTopLeft:[28,48],paddingBottomRight:[28,36]})}

var store=new Promise(function(ok){try{var r=indexedDB.open('catchtrace-tiles',1);r.onupgradeneeded=function(){r.result.createObjectStore('tiles').createIndex('at','at')};r.onsuccess=function(){ok(r.result)};r.onerror=function(){ok(null)}}catch(e){ok(null)}});
function read(key){return store.then(function(db){return db&&new Promise(function(ok){var r=db.transaction('tiles').objectStore('tiles').get(key);r.onsuccess=function(){ok(r.result)};r.onerror=function(){ok(null)}})})}
var writes=0;function keep(key,data){return store.then(function(db){if(!db)return;try{var s=db.transaction('tiles','readwrite').objectStore('tiles');s.put({data:data,at:Date.now()},key);
if(++writes%50===1){var c=s.count();c.onsuccess=function(){var extra=c.result-LIMIT;if(extra>0)s.index('at').openCursor().onsuccess=function(e){var cur=e.target.result;if(cur&&extra-->0){cur.delete();cur.continue()}}}}}catch(e){}})}
var told=null;function tell(ok){if(told!==ok){told=ok;send({type:'tiles',available:ok})}}
var Tiles=L.GridLayer.extend({createTile:function(c,done){var img=document.createElement('img');img.alt='';img.width=img.height=256;var key=c.z+'/'+c.x+'/'+c.y;
var show=function(data){var u=URL.createObjectURL(new Blob([data],{type:'image/png'}));img.onload=function(){URL.revokeObjectURL(u);done(null,img)};img.src=u};
read(key).then(function(hit){var fresh=hit&&Date.now()-hit.at<KEEP;if(fresh){show(hit.data);if(told===null)tell(true);return}
fetch('https://tile.openstreetmap.org/'+key+'.png').then(function(r){if(!r.ok)throw 0;return r.arrayBuffer()}).then(function(d){tell(true);keep(key,d);show(d)}).catch(function(){if(hit)show(hit.data);else{tell(false);done(new Error('tile'),img)}})});return img}});
var tiles=new Tiles({attribution:'© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors'}).addTo(map);
window.addEventListener('online',function(){told=null;tiles.redraw()});

function icon(m,on){var c=COLORS[m.type]||'#526679',g=DARK[m.type]?'#0b2a4a':'#fff';return L.divIcon({className:on?'on':'',iconSize:[34,42],iconAnchor:[17,41],tooltipAnchor:[0,-38],html:'<div class="pin"><svg width="34" height="42" viewBox="0 0 34 42"><path d="M17 41C9 31 1.5 25 1.5 16.6a15.5 15.5 0 0 1 31 0C32.500 25 25 31 17 41Z" fill="'+c+'" stroke="#fff" stroke-width="2"/><g transform="translate(6 5.500)" fill="none" stroke="'+g+'" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"><path d="'+(SYMBOLS[m.type]||'')+'"/></g></svg>'+(m.alert?'<span class="alert"></span>':'')+'</div>'})}
var layer=L.layerGroup().addTo(map),picker=null,seen='',picking=false;
function data(m){picking=m.picking;layer.clearLayers();
m.markers.forEach(function(k){var on=k.id===m.selected,i=icon(k,on),mk=L.marker([k.latitude,k.longitude],{icon:i,title:k.label,alt:k.label,keyboard:true,zIndexOffset:on?1000:0,opacity:picking?.55:1});mk.bindTooltip(document.createTextNode(k.label).textContent.replace(/[&<>]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;'}[c]}),{direction:'top'});if(!picking)mk.on('click',function(){send({type:'select',id:k.id})});mk.addTo(layer);
if(k.tag){var t=document.createElement('span');t.className='tag';t.textContent=k.tag;mk.getElement().firstChild.appendChild(t)}});
if(picker){picker.remove();picker=null}
if(picking&&m.pick){picker=L.marker([m.pick.latitude,m.pick.longitude],{draggable:true,autoPan:true,icon:icon({type:'landing_site'},true),zIndexOffset:2000}).addTo(map);picker.on('dragend',function(){var p=picker.getLatLng();send({type:'pick',latitude:p.lat,longitude:p.lng})});if(!map.getBounds().pad(-.1).contains(picker.getLatLng()))map.setView(picker.getLatLng(),Math.max(map.getZoom(),14))}
var ids=m.markers.map(function(k){return k.id}).sort().join();
if(!picking&&ids!==seen&&m.markers.length){seen=ids;area=L.latLngBounds(m.markers.map(function(k){return[k.latitude,k.longitude]}));fit()}
if(!picking&&m.selected){var s=m.markers.find(function(k){return k.id===m.selected});if(s&&!map.getBounds().pad(-.15).contains([s.latitude,s.longitude]))map.panTo([s.latitude,s.longitude])}}
map.on('click',function(e){if(picking)send({type:'pick',latitude:e.latlng.lat,longitude:e.latlng.lng})});
var box=document.getElementById('map');['pointerdown','wheel','keydown'].forEach(function(e){box.addEventListener(e,function(){touched=true},{passive:true,capture:true})});
window.receive=function(s){var m;try{m=typeof s==='string'?JSON.parse(s):s}catch(e){return}if(m&&m.type==='data')data(m)};
if(!window.ReactNativeWebView)window.addEventListener('message',function(e){if(e.source===parent)window.receive(e.data)});
new ResizeObserver(function(){map.invalidateSize();if(!touched)fit()}).observe(box);send({type:'ready'})})()</script></body></html>`;
