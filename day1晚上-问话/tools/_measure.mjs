import { CDP } from "../../day 1书房/tools/cdp.mjs";
const fileUrl = "file://" + encodeURI("/Users/luoxiwen/unsigned-verdict-personal/day1晚上-问话/问话.html");
const cdp = await CDP.launch({ width: 1280, height: 720 });
const ev = async (e) => (await cdp.evaluate(e)).result.value;
await cdp.open(fileUrl + "?v=1&found=marriage,letter&testimony=none&from=study");
await new Promise(r=>setTimeout(r,600));
console.log(await ev(`(()=>{
  const r = s => { const e=document.querySelector(s); const b=e.getBoundingClientRect(); return {x:Math.round(b.x),y:Math.round(b.y),w:Math.round(b.width),h:Math.round(b.height)}; };
  const nb=r('#notes-button'), bb=r('#back-button'), dw=r('#drawer'), hd=r('.q-heading');
  return JSON.stringify({notes:nb, back:bb, drawer:dw, heading:hd, flexDir:getComputedStyle(document.querySelector('.q-topright')).flexDirection},null,1);
})()`));
await cdp.close();
