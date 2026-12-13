'use strict';
const $=q=>document.querySelector(q);
const v=$('video'),cover=$('#cover'),save=$('#save'),download=$('#download');
const now=()=>v.currentTime||0;
const stamp=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const enc=new TextEncoder();
const bin64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')), c=>c.charCodeAt(0));
let meta,key,id,tab,mode='chapters',savedAt=0,local='',pending,reading=false,full=false;
const remembered=()=>{try{return Number(localStorage.getItem('at-'+id))||0;}catch{return 0;}};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
function message(text,recover=false) {
  $('#status').hidden=!text;
  $('#notice').textContent=text;
  $('#recover').hidden=!recover;
}
function gate(title,note,retry=false){
  $('#gateTitle').textContent=title;
  $('#gateNote').textContent=note;
  $('#retry').hidden=!retry;
}
$('#retry').onclick=()=>location.reload();
window.addEventListener('hashchange',()=>location.reload());
async function openBlock(label) {
  for(let n=0;;n++){
    try {
      const file=await fetch('./media/'+id+'/'+label+'.bin',{credentials:'omit',cache:n?'reload':'force-cache',referrerPolicy:'no-referrer'});
      if(file.status===404 && label==='index') throw Error('missing');
      if(!file.ok)throw Error('offline');
      const buf=new Uint8Array(await file.arrayBuffer());
      return await crypto.subtle.decrypt({name:'AES-GCM',iv:buf.subarray(0,12),additionalData:enc.encode(String(label))},key,buf.subarray(12));
    }catch(e) {
      if(e.message==='missing'||n>=2)throw e;
      await pause(450*(n+1));
    }
  }
}
function highlight(){
  const time=now(),items=meta[mode];
  const idx=items.findLastIndex?items.findLastIndex(c=>c.at<=time+0.03):items.filter(c=>c.at<=time+.03).length-1;
  Array.from($('#list').children).forEach((el,i)=>{
    const state=i===idx && (mode==='chapters'||time<items[i].until);
    if(el.getAttribute('aria-current')!==String(state))el.setAttribute('aria-current',String(state));
  });
}
function showMenu(next){
  mode=next;
  for(const name of ['chapters','scenes','speakers'])$('#'+name).setAttribute('aria-pressed',String(name===mode));
  const list=$('#list');
  list.replaceChildren();
  meta[mode].forEach(item=>{
    const row=document.createElement('button'),pic=document.createElement('span'),image=document.createElement('img'),label=document.createElement('span'),time=document.createElement('time');
    row.className='row';pic.className='still';image.alt='';
    image.src='data:image/jpeg;base64,'+item.thumb;
    time.textContent=stamp(item.at);label.textContent=item.name;
    pic.append(image,time);row.append(pic,label);list.append(row);
    row.onclick=()=>{jump(item.at); if(matchMedia('(max-width:940px)').matches)$('#frame').scrollIntoView({block:'start'});};
  });
  list.scrollTop=0;highlight();
}
function jump(t) {
  pending=Math.max(0,Math.min(t,meta.duration-.05));
  $('#resume').hidden=true;
  if(!v.getAttribute('src') || reading)return;
  if(v.error && !full){prepare(true);return;}
  try {v.currentTime=pending;}catch{}
  if(v.readyState>=1)pending=undefined;
  v.controls=true;cover.hidden=true;
  v.play().catch(e=>{
    if(e.name==='NotAllowedError')message('Нажмите кнопку воспроизведения в плеере.');
  });
}
function attach(src){
  reading=false;
  v.src=src;cover.disabled=false;
  if(pending!==undefined)jump(pending);
}
async function prepare(asPlayer){
  if(asPlayer)full=true;
  if(local){if(asPlayer)attach(local);return;}
  if(prepare.busy)return;
  prepare.busy=true;
  if(full)reading=true;
  const bar=$('#load'),count=Math.ceil(meta.length/meta.step),chunks=new Array(count);
  let loaded=0,next=0;
  save.disabled=true;bar.hidden=false;bar.value=0;
  const update=()=>message((full?'Загружаем видео':'Готовим MP4')+' · '+Math.floor(loaded*100/meta.length)+'% из '+Math.round(meta.length/1e6)+' МБ');
  update();
  let failed=false;
  const fetchNext=async()=>{
    while(next<count&&!failed) {
      const n=next++;
      const part=await openBlock(n);
      if(failed)return;
      if(part.byteLength!==Math.min(meta.step,meta.length-meta.step*n))throw Error('size');
      chunks[n]=new Blob([part]);loaded+=part.byteLength;bar.value=loaded/meta.length;update();
    }
  };
  try {
    await Promise.all([fetchNext(),fetchNext(),fetchNext()]);
    const file=new Blob(chunks,{type:'video/mp4'});
    if(file.size!==meta.length)throw Error('size');
    local=URL.createObjectURL(file);
    download.href=local;download.download=meta.filename;
    download.hidden=false;save.hidden=true;
    message('');
    if(full)attach(local);
    else download.click();
  } catch {
    failed=true;
    message('Загрузка прервалась. Проверьте подключение и повторите попытку.',true);
  } finally {bar.hidden=true;save.disabled=false;prepare.busy=false;}
}
async function initStream(){
  if(!('serviceWorker' in navigator))return false;
  const sw=navigator.serviceWorker;
  const workerURL=new URL('./stream.js',location.href).href;
  const controlled=()=>sw.controller?.scriptURL===workerURL;
  sw.addEventListener('message',e=>{
    if(e.source?.scriptURL===workerURL && e.data?.tab===tab && e.ports[0]){
      e.ports[0].postMessage({id,key,step:meta.step,length:meta.length});
    }
  });
  await sw.register('./stream.js',{scope:'./',updateViaCache:'none'});
  await sw.ready;
  if(!controlled())await new Promise(r=>sw.addEventListener('controllerchange',r,{once:true}));
  return controlled();
}
function bind(){
  $('#chapters').onclick=()=>showMenu('chapters');
  $('#scenes').onclick=()=>showMenu('scenes');
  $('#speakers').onclick=()=>showMenu('speakers');
  cover.onclick=()=>jump(now());
  $('#back').onclick=()=>jump(now()-10);
  $('#ahead').onclick=()=>jump(now()+10);
  $('select').onchange=e=>{v.defaultPlaybackRate=v.playbackRate=Number(e.target.value);};
  $('#recover').onclick=()=>{pending=pending??now();prepare(true);};
  save.onclick=()=>prepare(false);
  v.addEventListener('loadedmetadata',()=>{
    if(pending!==undefined){v.currentTime=pending;pending=undefined;}
    if(!prepare.busy)message('');
  });
  v.addEventListener('play',()=>{
    cover.hidden=true;v.controls=true;$('#resume').hidden=true;
    if(!prepare.busy)message('');
  });
  let waitTimer;
  v.addEventListener('waiting',()=>{
    clearTimeout(waitTimer);
    waitTimer=setTimeout(()=>{
      if(!full&&!prepare.busy&&v.readyState<3&&!v.paused)message('Буферизация затянулась. Можно загрузить видео целиком.',true);
    },9000);
  });
  v.addEventListener('playing',()=>{
    clearTimeout(waitTimer);
    if(!prepare.busy)message('');
  });
  v.addEventListener('error',()=>{
    if(full){message('Браузер не открыл видео. Сохраните MP4 и откройте его на телефоне.');return;}
    pending=pending??now();
    if(cover.hidden || pending>0)prepare(true);
    else message('Потоковый просмотр недоступен в этом браузере.',true);
  });
  v.addEventListener('timeupdate',()=>{
    highlight();
    if(Math.abs(now()-savedAt)>2){
      savedAt=now();
      try{localStorage.setItem('at-'+id,String(savedAt));}catch{}
    }
  });
  v.addEventListener('ended',()=>{
    try{localStorage.removeItem('at-'+id);}catch{}
  });
  document.addEventListener('keydown',e=>{
    if(e.target!==document.body||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.code==='Space'){e.preventDefault();if(v.paused)jump(now());else v.pause();}
    if(e.code==='ArrowRight'||e.code==='ArrowLeft'){e.preventDefault();jump(now()+(e.code==='ArrowRight'?10:-10));}
  });
}
async function start(){
  const token=location.hash.slice(1);
  if(!/^[A-Za-z0-9_-]{43}$/.test(token)){
    gate('Нужна полная ссылка','Откройте ссылку из сообщения целиком, включая все символы после знака #.');return;
  }
  if(!window.crypto?.subtle){gate('Откройте в браузере','Используйте Safari или Chrome и полную ссылку из сообщения.');return;}
  try{
    const bytes=bin64(token+'=');
    key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
    id=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))).slice(0,10).map(i=>i.toString(16).padStart(2,'0')).join('');
    // Isolate both cached chunks and the saved playback position by cut.
    const edition=new URLSearchParams(location.search).get('v');
    id+=edition==='5'?'/v5':edition==='3'?'/v3':'/v4';
    bytes.fill(0);
    tab=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    meta=JSON.parse(new TextDecoder().decode(await openBlock('index')));
  }catch(e){
    if(e.message==='missing'||e.name==='OperationError')gate('Видео не найдено','Проверьте, что ссылка скопирована полностью. Если ее обновили, откройте последнее сообщение.',true);
    else gate('Не удалось загрузить видео','Проверьте подключение к интернету и попробуйте снова.',true);
    return;
  }
  const opening=id.endsWith('/v5');
  if(opening||id.endsWith('/v4')){
    // This comparison stays inside the same unlocked viewing session.
    const swap=$('#opening');
    swap.hidden=false;
    swap.textContent=opening?'К полной версии · 25:13':'Новое вступление · 0:19';
    swap.onclick=()=>{
      const next=new URL(location.href);
      next.searchParams.set('v',opening?'4':'5');
      location.assign(next.href);
    };
  }
  if(opening){
    $('#speakers').hidden=true;
    $('#chapters').textContent='По кадрам';
    $('#scenes').textContent='Склейки';
  }
  $('#title').textContent=meta.title;
  $('#version').textContent=meta.version;
  $('#cover img').src='data:image/jpeg;base64,'+meta.poster;
  $('#runtime').textContent=$('#duration').textContent=stamp(Math.round(meta.duration));
  const previous=remembered();
  if(previous>8&&previous<meta.duration-8){
    $('#resume').textContent='Продолжить с '+stamp(previous);
    $('#resume').hidden=false;
    $('#resume').onclick=()=>jump(previous);
  }
  bind();showMenu('chapters');
  $('#gate').hidden=true;$('main').hidden=false;save.hidden=false;
  const ok=await Promise.race([initStream().catch(()=>false),pause(4200).then(()=>false)]);
  if(ok)attach('./watch.mp4?tab='+tab);
  else await prepare(true);
}
start().catch(()=>gate('Не удалось запустить плеер','Попробуйте открыть ссылку в Safari или Chrome.',true));
