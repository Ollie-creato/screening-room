'use strict';
// A revision is immutable. No access token, origin or arbitrary path comes from the URL.
self.econaryBlock=async function(revision,id,label,attempt=0){
  if (!/^[a-f0-9]{40}$/.test(revision) || !/^[a-f0-9]{20}$/.test(id) ||
      !(label==='index'||(Number.isSafeInteger(label)&&label>=0))) throw Error('invalid');
  const url='https://raw.githubusercontent.com/Ollie-creato/screening-room/'+revision+
    '/econary/media/'+id+'/'+label+'.bin';
  const controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),30000);
  try{
    const response=await fetch(url+(attempt?'?retry='+attempt:''),{
      mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
      cache:attempt?'reload':'force-cache',signal:controller.signal
    });
    if(!response.ok)throw Error(response.status===404?'missing':'offline');
    const data=new Uint8Array(await response.arrayBuffer());
    if(data.length<28)throw Error('incomplete');
    return data;
  }finally{clearTimeout(timer);}
};
