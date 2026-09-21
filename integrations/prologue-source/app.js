const characters = {
  bertha: {
    index: "01 / 被叙述的人",
    title: "Bertha Mason",
    role: "我被带到英格兰，等候一纸将我永久关进阁楼的鉴定。",
    body: "我记得自己的名字，也记得每一扇从外面锁上的门。罗切斯特说我的母亲曾经疯癫，因此我也注定如此。四天三夜里，我要找回证据与证词，让医生知道：这不是照顾，而是一场被写好的判决。",
    quote: "“请先听我说完。”"
  },
  rochester: {
    index: "02 / 既定叙述的主人",
    title: "Edward Rochester",
    role: "我的丈夫。他比我更早向医生讲完了那个关于“疯妻”的故事。",
    body: "作为没有继承权的次子，他被父亲送往牙买加，迎娶了有财产的我。他称自己同样被困在家族与婚姻里；但如今，他要用“遗传”与“照顾”解释我的囚禁，把我的每一句辩白都写成病症。",
    quote: "“她又开始把记忆编成故事了。”"
  },
  doctor: {
    index: "03 / 尚未落笔的裁决者",
    title: "The Physician",
    role: "受罗切斯特邀请而来。他自认中立，手边却放着一份预先写好的鉴定。",
    body: "精神病学刚刚获得它的权威。面对一位丈夫、一段家族病史和一所英国庄园，医生起初相信罗切斯特的说法。我要让他追问：谁提供材料、谁支付诊费、谁从这纸判决里获利。",
    quote: "“证明不应先于查证。”"
  },
  servant: {
    index: "04 / 被迫沉默的见证者",
    title: "The House Servant",
    role: "她在庄园待得足够久，见过那些被选择性遗忘的往事。",
    body: "她知道罗切斯特为婚姻而来的缘由，也记得母亲被关起来后如何向外求助。她害怕失去工作，更害怕成为下一个被说成“记错了”的人。若她愿意作证，碎片般的文件才会成为能够让医生重新判断的事实。",
    quote: "“有些事我亲眼见过；只是这座房子从不鼓励人把它说出来。”"
  }
};

const titleScreen = document.querySelector("#title-screen");
const dossierScreen = document.querySelector("#dossier-screen");
const enterButton = document.querySelector("#enter-button");
const backButton = document.querySelector("#back-button");
const stage = document.querySelector("#character-stage");
const notice = document.querySelector("#coming-soon");
let noticeTimer;

function switchScreen(toDossier) {
  window.clearTimeout(noticeTimer);
  notice.classList.remove("is-visible");
  titleScreen.hidden = toDossier;
  dossierScreen.hidden = !toDossier;
  titleScreen.inert = toDossier;
  dossierScreen.inert = !toDossier;
  titleScreen.classList.toggle("is-visible", !toDossier);
  dossierScreen.classList.toggle("is-visible", toDossier);
}

function updateCharacter(id) {
  const data = characters[id];
  document.querySelector("#character-index").textContent = data.index;
  document.querySelector("#character-title").textContent = data.title;
  document.querySelector("#character-role").textContent = data.role;
  document.querySelector("#character-body").textContent = data.body;
  document.querySelector("#character-quote").textContent = data.quote;
  document.querySelectorAll(".character").forEach((button) => {
    const selected = button.dataset.character === id;
    button.classList.toggle("is-selected", selected);
    button.setAttribute("aria-selected", String(selected));
  });
}

enterButton.addEventListener("click", () => switchScreen(true));
backButton.addEventListener("click", () => switchScreen(false));
stage.addEventListener("click", (event) => {
  const button = event.target.closest(".character");
  if (button) updateCharacter(button.dataset.character);
});
document.querySelector("#consultation-button").addEventListener("click", () => {
  notice.textContent = "“第一次会诊”将连接后续剧情；本次 MVP 在此结束。";
  notice.classList.add("is-visible");
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => notice.classList.remove("is-visible"), 3200);
});

if (new URLSearchParams(window.location.search).get("screen") === "dossier") switchScreen(true);
