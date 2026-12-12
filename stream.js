'use strict';
// A playback session belongs to one open tab. No plaintext or key is stored.
self.addEventListener('install', event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
const scope = self.registration.scope;
const mediaURL = new URL('watch.mp4', scope);
const blocks = new Map();
async function requestSession(tab, clientId) {
  const clients = (await self.clients.matchAll({type:'window'}))
    .filter(c => c.url.startsWith(scope) && (!clientId || c.id === clientId));
  if (!clients.length) return null;
  return new Promise(resolve => {
    const timer = setTimeout(()=>resolve(null),3500);
    for(const client of clients){
      const channel = new MessageChannel();
      channel.port1.onmessage = event => {
        if(event.data?.key) {clearTimeout(timer); resolve(event.data);}
        channel.port1.close();
      };
      client.postMessage({tab}, [channel.port2]);
    }
  });
}
async function read(session,n) {
  const name = session.id+'/'+n;
  if (!blocks.has(name)) {
    const job = (async()=>{
      for(let attempt=0;;attempt++){
        try {
          const resp = await fetch(new URL('media/'+name+'.bin',scope),{cache:attempt?'reload':'force-cache',credentials:'omit',referrerPolicy:'no-referrer'});
          if(!resp.ok) throw Error('media');
          const file = new Uint8Array(await resp.arrayBuffer());
          const data = await crypto.subtle.decrypt({name:'AES-GCM',iv:file.subarray(0,12),additionalData:new TextEncoder().encode(String(n))},session.key,file.subarray(12));
          if(data.byteLength!==Math.min(session.step, session.length-n*session.step))throw Error('size');
          return new Uint8Array(data);
        } catch(e) {
          if(attempt>=2)throw e;
          await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
        }
      }
    })();
    blocks.set(name,job);
    job.catch(()=>blocks.delete(name));
    if(blocks.size>4)blocks.delete(blocks.keys().next().value);
  }
  return blocks.get(name);
}
async function stream(event,tab){
  const session=await requestSession(tab,event.clientId);
  if(!session)return new Response(null,{status:403});
  const {length,step}=session;
  const req=event.request, range=req.headers.get('range');
  const m=range && /^bytes=(\d*)-(\d*)$/i.exec(range);
  const start=m ? m[1]? Number(m[1]):Math.max(0,length-Number(m[2])) : 0;
  const end=m && m[1] && m[2]? Math.min(length-1,Number(m[2])):length-1;
  if((range && !m)||start>end||start>=length)return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+length}});
  const headers={'Accept-Ranges':'bytes','Content-Type':'video/mp4','Content-Length':String(end-start+1),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(m)headers['Content-Range']='bytes '+start+'-'+end+'/'+length;
  let p=start,stopped=false;
  const body=req.method==='HEAD'?null:new ReadableStream({
    async pull(controller) {
      const n=Math.floor(p/step), data=await read(session,n);
      if(stopped)return;
      const segment=data.subarray(p%step,Math.min(data.length,end+1-n*step));
      p+=segment.length;
      controller.enqueue(segment);
      if(p>end)controller.close();
    },
    cancel(){stopped=true;}
  });
  return new Response(body,{status:m?206:200,headers});
}
self.addEventListener('fetch',event=>{
  const u=new URL(event.request.url);
  if(u.origin===mediaURL.origin && u.pathname===mediaURL.pathname){
    const tab=u.searchParams.get('tab');
    event.respondWith(tab?stream(event,tab):Promise.resolve(new Response(null,{status:403})));
  }
});
