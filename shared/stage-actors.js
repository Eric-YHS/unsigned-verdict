(function(){
  "use strict";
  var stage=document.querySelector('.consult-stage[data-uv-scene],.d2-stage[data-uv-scene],.q-stage[data-uv-scene]');
  if(!stage)return;
  stage.classList.add('uv-actor-stage');

  /* Give every act a common, inspectable motion contract. */
  var actors=Array.prototype.slice.call(stage.querySelectorAll('.character-emphasis'));
  actors.forEach(function(actor){
    var m=(actor.className||'').match(/emphasis-(bertha|rochester|doctor|servant)/);
    if(m)actor.dataset.actor=m[1];
  });

  var update=function(){
    var active=stage.getAttribute('data-speaker')||'none';
    stage.dataset.activeSpeaker=active;
    actors.forEach(function(actor){
      var on=actor.dataset.actor===active;
      actor.dataset.motion=on?'speaking':'idle';
    });
  };
  update();
  if(window.MutationObserver){
    new MutationObserver(update).observe(stage,{attributes:true,attributeFilter:['data-speaker']});
  }
})();