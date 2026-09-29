import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { CDP } from "./cdp.mjs";

const ROOT=resolve(".");
const specs=[
  ["bertha","assets/bertha-aligned.png","assets/bertha-stage.png"],
  ["rochester","assets/rochester-aligned.png","assets/rochester-stage.png"],
  ["doctor","assets/doctor-aligned.png","assets/doctor-stage.png"],
  ["servant","assets/servant-aligned.png","assets/servant-stage.png"],
];

const transform = async function(){
  const img=document.querySelector("img"); if(!img) throw new Error("image document missing");
  if(img.decode) await img.decode();
  const c=document.createElement("canvas"); c.width=img.naturalWidth;c.height=img.naturalHeight;
  const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(img,0,0);
  const im=x.getImageData(0,0,c.width,c.height),d=im.data,w=c.width,h=c.height;
  let edge=0,whiteBefore=0,whiteAfter=0,replaced=0;
  const bright=(i)=>Math.min(d[i],d[i+1],d[i+2])>205;
  for(let y=0;y<h;y++)for(let xx=0;xx<w;xx++){
    const i=(y*w+xx)*4,a=d[i+3]; if(a===0||a>=250)continue;
    edge++;if(bright(i))whiteBefore++;
    let sr=0,sg=0,sb=0,n=0;
    for(let r=1;r<=3&&!n;r++)for(let yy=Math.max(0,y-r);yy<=Math.min(h-1,y+r);yy++)
      for(let nx=Math.max(0,xx-r);nx<=Math.min(w-1,xx+r);nx++){
        if(Math.abs(nx-xx)!==r&&Math.abs(yy-y)!==r)continue;
        const j=(yy*w+nx)*4;
        if(d[j+3]>=245){sr+=d[j];sg+=d[j+1];sb+=d[j+2];n++;}
      }
    if(n){
      const nr=sr/n,ng=sg/n,nb=sb/n;
      const whiteness=Math.max(0,(Math.min(d[i],d[i+1],d[i+2])-175)/80);
      const weight=Math.max(.62,Math.min(1,(1-a/255)*.75+whiteness*.55));
      d[i]=Math.round(d[i]*(1-weight)+nr*weight);
      d[i+1]=Math.round(d[i+1]*(1-weight)+ng*weight);
      d[i+2]=Math.round(d[i+2]*(1-weight)+nb*weight);
      replaced++;
    }
  }
  for(let i=0;i<d.length;i+=4)if(d[i+3]>0&&d[i+3]<250&&Math.min(d[i],d[i+1],d[i+2])>205)whiteAfter++;
  x.putImageData(im,0,0); window.__stageAsset=c.toDataURL("image/png");
  return {width:w,height:h,edge,whiteBefore,whiteAfter,replaced,beforeRatio:edge?whiteBefore/edge:0,afterRatio:edge?whiteAfter/edge:0};
};

const cdp=await CDP.launch({port:9388,width:1536,height:900});
try{
  for(const [id,input,output] of specs){
    await cdp.open(pathToFileURL(resolve(ROOT,input)).href);
    const stats=await cdp.evaluate("(" + transform.toString() + ")()");
    if(stats.result.subtype==="error") throw new Error(JSON.stringify(stats.result));
    const s=stats.result.value;
    if(!s||s.width!==1536||s.height!==740) throw new Error(id+" unexpected dimensions "+JSON.stringify(s));
    if(s.afterRatio>s.beforeRatio+.00001) throw new Error(id+" halo worsened "+JSON.stringify(s));
    if(["doctor","servant"].includes(id)&&s.afterRatio>0.06) throw new Error(id+" white fringe remains too high "+JSON.stringify(s));
    await cdp.saveDataUrl(resolve(ROOT,output),"window.__stageAsset");
    console.log("stage-asset",id,JSON.stringify(s));
  }
}finally{await cdp.close();}
