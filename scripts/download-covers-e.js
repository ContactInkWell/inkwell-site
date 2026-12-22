const fs = require('fs');
const https = require('https');
globalThis.window = {};
eval(fs.readFileSync('js/data-new-e.js','utf8'));
const stories = window.NEW_STORIES_E;
function fetchJson(url){return new Promise((res,rej)=>{https.get(url,r=>{let d='';r.on('data',c=>d+=c);r.on('end',()=>{try{res(JSON.parse(d));}catch(e){rej(e);}});}).on('error',rej);});}
function download(url,dest,redirects){redirects=redirects||0;return new Promise((res,rej)=>{const f=fs.createWriteStream(dest);https.get(url,r=>{if(r.statusCode>=300&&r.statusCode<400&&r.headers.location){f.close();if(redirects>5){rej(new Error('too many'));return;}const loc=r.headers.location.startsWith('http')?r.headers.location:'https://covers.openlibrary.org'+r.headers.location;download(loc,dest,redirects+1).then(res).catch(rej);return;}if(r.statusCode!==200){f.close();rej(new Error('status '+r.statusCode));return;}r.pipe(f);f.on('finish',()=>{f.close();res();});}).on('error',e=>{f.close();rej(e);});});}
(async()=>{
  for(const s of stories){
    const q=encodeURIComponent(s.title+' '+(s.author&&s.author.name));
    const url='https://openlibrary.org/search.json?q='+q+'&fields=cover_i&limit=1';
    try{
      const j=await fetchJson(url);
      const ci=j.docs&&j.docs[0]&&j.docs[0].cover_i;
      if(ci){
        const coverUrl='https://covers.openlibrary.org/b/id/'+ci+'-L.jpg';
        const dest='assets/covers/'+s.id+'.jpg';
        await download(coverUrl,dest);
        console.log('OK',s.id,ci);
      } else { console.log('NOCOVER',s.id); }
    } catch(e){ console.log('ERR',s.id,e.message); }
  }
  console.log('done');
})();