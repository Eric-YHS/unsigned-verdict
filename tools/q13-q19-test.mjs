import fs from "node:fs";

let pass=0;
const ok=(name,cond)=>{ if(!cond) throw new Error("FAIL "+name); pass++; console.log("✓",name); };
const read=(p)=>fs.readFileSync(new URL("../"+p,import.meta.url),"utf8");

const pages=[
  ["consultation/consult.html","parlor"],
  ["day1晚上-问话/问话.src.html","corridor"],
  ["day2 consultation/consult.src.html","parlor"],
  ["day2晚上/corridor.src.html","corridor"],
  ["day3 consultation/consult.src.html","parlor"],
  ["day3晚上/doctor.src.html","garden"],
  ["day4 consultation/consult.src.html","parlor"],
];
for(const [p,scene] of pages){
  const s=read(p);
  ok(p+" loads shared stage CSS",s.includes("../shared/stage-actors.css"));
  ok(p+" loads shared stage JS",s.includes("../shared/stage-actors.js"));
  ok(p+" declares scene contract",s.includes('data-uv-scene="'+scene+'"'));
  ok(p+" uses de-fringed stage portraits",!/src="[^"]*-aligned\.png"/.test(s) && /src="[^"]*-stage\.png"/.test(s));
}
for(const p of [
  "day1晚上-问话/问话.js",
  "day2晚上/corridor.js",
  "day3 consultation/consult.js",
  "day3晚上/doctor.js",
  "day4 consultation/consult.js",
]){
  const s=read(p);
  ok(p+" does not hijack Tab",!/key\s*===\s*["']Tab["'][\s\S]{0,100}preventDefault\s*\(/.test(s));
}
const css=read("shared/stage-actors.css");
ok("shared speaker contract covers all four actors",
  ["bertha","rochester","doctor","servant"].every(id=>css.includes('[data-speaker="'+id+'"]')));
ok("actor motion has idle keyframes",css.includes("@keyframes uv-actor-idle"));
ok("actor motion has speaking keyframes",css.includes("@keyframes uv-actor-speak"));
ok("actor layers use intentional contain composition",css.includes("object-fit:contain !important"));
ok("missing feet are hidden with an intentional alpha fade",css.includes("mask-image:linear-gradient"));
ok("corridor layer is softened to match 720px backdrop",css.includes("blur(.32px)"));
ok("large floating UI shadow removed from actor contract",!css.includes("0 8px 24px")&&!css.includes("0 8px 26px"));
ok("stage adds contact shadows",css.includes("radial-gradient(ellipse 10% 2.8%"));
ok("doctor and servant pale matte uses scene-aware multiply",css.includes(":is(.emphasis-doctor,.emphasis-servant)")&&css.includes("mix-blend-mode:multiply"));
ok("garden actor blocking is independently staged",css.includes('[data-uv-scene="garden"] > .emphasis-rochester')&&css.includes("--uv-x:-18%"));
ok("old global dossier :has selector not copied into scenes",!read("styles.css").includes(".character-stage:has("));
ok("dossier selection selector remains on dossier only",read("dossier.css").includes(".character-stage:has("));
for(const p of ["consultation/consult.css","day1晚上-问话/问话.css","day2 consultation/consult.css","day2晚上/corridor.css","day3晚上/doctor.css"]){
  const s=read(p);
  ok(p+" has no legacy actor drop shadow",!/(?:character-emphasis|emphasis-servant)[\s\S]{0,220}drop-shadow\(0 8px/.test(s));
}
ok("standalone builder preserves alpha for stage portraits",read("tools/build-standalone.mjs").includes("aligned|stage|cutout"));\nconsole.log("\nQ13-Q19 static contracts:",pass,"passed");
