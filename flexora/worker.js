import html from "./index.html";
import sw from "./sw.js.txt";
import icon180 from "./icon-180.png";
import icon512 from "./icon-512.png";
const manifest=JSON.stringify({name:"BG27 Flexora",short_name:"Flexora",start_url:"/",display:"standalone",background_color:"#000000",theme_color:"#000000",
  icons:[{src:"/icon-180.png",sizes:"180x180",type:"image/png"},{src:"/icon-512.png",sizes:"512x512",type:"image/png"}]});
export default {
  fetch(req){
    const p=new URL(req.url).pathname;
    const r=(b,t,c="no-cache")=>new Response(b,{headers:{"content-type":t,"cache-control":c}});
    if(p==="/sw.js")return r(sw,"application/javascript");
    if(p==="/manifest.webmanifest")return r(manifest,"application/manifest+json");
    if(p==="/icon-180.png")return r(icon180,"image/png","public, max-age=86400");
    if(p==="/icon-512.png")return r(icon512,"image/png","public, max-age=86400");
    return r(html,"text/html; charset=utf-8");
  }
};
