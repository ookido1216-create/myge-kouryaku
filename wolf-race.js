/* Hidden wolf race: guide images only; local high score. */
window.mountWolfRace = function mountWolfRace(panel,wolves,items){
 'use strict';
 if(!wolves.length||!items.some(x=>!x.heal))return;
 const make=(parent,tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;parent.append(n);return n;};
 const button=(parent,txt,cls='wr-button')=>{const n=make(parent,'button',cls,txt);n.type='button';return n;};
 const img=(parent,entry,cls)=>{const n=make(parent,'img',cls);n.src=entry.image;n.alt=entry.name;n.draggable=false;return n;};
 const choose=a=>a[Math.floor(Math.random()*a.length)];
 if(!document.getElementById('wolf-race-style')){
  const style=document.createElement('style');style.id='wolf-race-style';
  style.textContent=`
  .search-play .wolf-peek{margin-left:auto;border:0;background:transparent;box-shadow:none;padding:4px;min-width:48px;min-height:48px}
  .wolf-peek img{display:block;width:42px;height:40px;object-fit:contain}
  @media(prefers-reduced-motion:no-preference){.wolf-peek img{animation:wr-peek 4.7s ease-in-out infinite}@keyframes wr-peek{0%,65%,100%{transform:none}72%{transform:translateX(-5px)}79%{transform:translateX(4px)}86%{transform:none}}}
  .search-play.wolf-race{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;padding:14px;background:#faf6e9;color:#263b30;border:1px solid #d5c8ac;border-radius:16px}
  .wolf-race [hidden]{display:none!important}.wolf-race p{margin:0;font-size:14px}.wr-title{font-size:20px;font-weight:800}.wr-info,.wr-choice,.wr-score{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.wr-info{justify-content:space-between}.wr-choice img{width:56px;height:54px;object-fit:contain}.wr-choice strong{flex:1;min-width:90px}.wr-hp{color:#bf313d;font-size:22px;letter-spacing:3px;white-space:nowrap}.wr-score{font-variant-numeric:tabular-nums;justify-content:space-between;font-size:14px}
  .wolf-race .wr-button{font-size:15px;font-weight:700;padding:8px 14px;background:#315e43;color:white;border:1px solid #244b34;min-height:46px;border-radius:10px}.wolf-race .wr-secondary{background:#fffdf4;color:#315e43;border:1px solid #b6c4ac;font-size:14px;min-height:44px;padding:6px 12px}.wolf-race .wr-jump{font-size:20px;min-height:58px;touch-action:manipulation;width:100%}
  .wr-track{position:relative;overflow:hidden;isolation:isolate;aspect-ratio:640/260;min-height:140px;border:1px solid #a6b894;border-radius:12px;background:linear-gradient(#dceee9 0%,#edf5de 57%,#b4d18e 58%,#8fb66b 78%,#b99a65 79%,#d4b986 100%);touch-action:manipulation;user-select:none;-webkit-user-select:none}
  .wr-track:before{content:'';position:absolute;left:0;right:0;top:78%;height:2px;background:#867347}.wr-track:after{content:'';position:absolute;left:0;right:0;top:85%;height:2px;background:repeating-linear-gradient(90deg,transparent 0 26px,#9e835a 26px 36px,transparent 36px 64px);opacity:.65}
  .wr-sprite{position:absolute;object-fit:contain;pointer-events:none;z-index:2;width:8.5%;height:22%;transform:translateX(-50%)}.wr-player{z-index:3;width:10%;height:26%}.wr-heal{filter:drop-shadow(0 0 3px #2a9f54)}.wr-result{background:#fffdf4;border:1px solid #d5c8ac;border-radius:12px;padding:12px;display:grid;gap:9px}.wr-result-title{color:#9c3038;font-size:21px;text-align:center}.wr-result-distance{text-align:center;font-size:22px;font-weight:bold}.wr-cause{display:flex;gap:10px;align-items:center}.wr-cause img{width:58px;height:56px;object-fit:contain}.wr-cause p{margin-top:3px}.wr-result button{width:100%}
  `;
  document.head.append(style);
 }
 panel.replaceChildren();
 const peek=button(panel,'','wolf-peek');peek.setAttribute('aria-label','ウルフの障害物レースを開く');img(peek,choose(wolves),'').alt='';
 peek.onclick=show;
 function show(){
  panel.replaceChildren();panel.classList.add('wolf-race');
  make(panel,'strong','wr-title','ウルフの障害物レース');
  const help=make(panel,'p','','タップでジャンプ！ 障害物を避け、回復アイテムを拾いながら遠くまで走ろう。体力は最大3、ウルフの性能は全員同じです。');
  const selection=make(panel,'div','wr-choice');
  let wolf=choose(wolves),phase='ready',hp=3,distance=0,best=0,elapsed=0,jumpAge=-1,inv=0,spawnIn=0,last=0,raf=0,objects=[];
  try{best=Math.max(0,Math.floor(Number(localStorage.getItem('cf3-wolf-race-best'))||0));}catch{}
  const selected=img(selection,wolf,'');const selectedName=make(selection,'strong','',wolf.name);
  const change=button(selection,'交代','wr-button wr-secondary');
  const hud=make(panel,'div','wr-info');const hearts=make(hud,'strong','wr-hp','♥♥♥');hearts.setAttribute('role','status');const score=make(hud,'span','wr-score','0 m');
  const bestText=make(panel,'p','','最高記録：'+best+' m');
  const track=make(panel,'div','wr-track');track.setAttribute('aria-label','走行コース。タップしてジャンプ');
  const player=img(track,wolf,'wr-sprite wr-player');player.style.left='17%';player.style.bottom='22%';
  const start=button(panel,'スタート');
  const jumpButton=button(panel,'ジャンプ！','wr-button wr-jump');jumpButton.hidden=true;
  const result=make(panel,'div','wr-result');result.hidden=true;
  make(result,'strong','wr-result-title','GAME OVER');
  const finalDistance=make(result,'div','wr-result-distance');
  const cause=make(result,'div','wr-cause');
  const again=button(result,'もう一度遊ぶ');
  const obstacles=items.filter(x=>!x.heal),recoveries=items.filter(x=>x.heal);
  const comments={
   '小石':'小さな石に大きな敗北。足元にはご注意を！',
   '丸太':'木を飛び越えるはずが、木に行く手を阻まれました。',
   '竹':'竹のようにしなやかに跳ぶには、まだ修行が必要そうです。',
   '古い骨':'ウルフも骨には目がないようです。今度は避けましょう！',
   'かたいこうら':'名前どおり、想像以上にかたかったようです。',
   'きのこ':'きのこに負けてしまいました。今日はきのこの勝ちです。'
  };
  function refresh(){hearts.textContent='♥'.repeat(hp)+'♡'.repeat(3-hp);hearts.setAttribute('aria-label','体力 '+hp+' / 3');score.textContent=Math.floor(distance)+' m';bestText.textContent='最高記録：'+best+' m';}
  function setWolf(){selected.src=player.src=wolf.image;selected.alt=player.alt=wolf.name;selectedName.textContent=wolf.name;}
  change.onclick=()=>{if(phase==='play'||wolves.length<2)return;wolf=choose(wolves.filter(x=>x.name!==wolf.name));setWolf();};
  change.disabled=wolves.length<2;
  function clearObjects(){for(const o of objects)o.node.remove();objects=[];}
  function begin(){
   if(phase==='play'||!panel.isConnected)return;
   cancelAnimationFrame(raf);clearObjects();phase='play';hp=3;distance=elapsed=inv=last=0;jumpAge=-1;spawnIn=.95;
   result.hidden=true;start.hidden=true;help.hidden=true;selection.hidden=true;jumpButton.hidden=false;player.style.opacity='1';player.style.bottom='22%';refresh();
   jumpButton.focus({preventScroll:true});raf=requestAnimationFrame(tick);
  }
  function jump(){if(phase==='play'&&jumpAge<0)jumpAge=0;}
  function spawn(){
   const entry=recoveries.length&&Math.random()<.23?choose(recoveries):choose(obstacles);
   const node=img(track,entry,'wr-sprite'+(entry.heal?' wr-heal':''));
   node.style.bottom='22%';node.style.left='108%';
   objects.push({entry,node,x:690,resolved:false});
  }
  function finish(entry){
   phase='done';cancelAnimationFrame(raf);jumpButton.hidden=true;selection.hidden=false;result.hidden=false;player.style.opacity='1';
   const n=Math.floor(distance),record=n>best;if(record){best=n;try{localStorage.setItem('cf3-wolf-race-best',String(best));}catch{}}
   refresh();finalDistance.textContent=n+' m'+(record?'　新記録！':'');
   cause.replaceChildren();img(cause,entry,'');const info=make(cause,'div');make(info,'strong','',entry.name);make(info,'p','',comments[entry.name]||entry.name+'にぶつかってしまいました。次こそは！');
   again.focus({preventScroll:true});
  }
  function tick(now){
   if(phase!=='play')return;
   if(!panel.isConnected){phase='closed';return;}
   if(document.hidden){last=now;raf=requestAnimationFrame(tick);return;}
   if(!last)last=now;const dt=Math.min(.05,(now-last)/1000);last=now;
   elapsed+=dt;const speed=Math.min(430,220+elapsed*2.6);distance+=speed*dt/20;
   inv=Math.max(0,inv-dt);
   let height=0;if(jumpAge>=0){jumpAge+=dt;if(jumpAge>=.72)jumpAge=-1;else height=112*Math.sin(Math.PI*jumpAge/.72);}
   player.style.bottom=(22+height/260*100)+'%';player.style.opacity=inv>0?'.55':'1';
   spawnIn-=dt;if(spawnIn<=0){spawn();spawnIn=1.05+Math.random()*.55;}
   for(const o of objects){
    o.x-=speed*dt;o.node.style.left=(o.x/640*100)+'%';
    if(!o.resolved&&Math.abs(o.x-108.8)<32&&height<37){
     o.resolved=true;
     if(o.entry.heal){hp=Math.min(3,hp+1);o.node.remove();o.collected=true;}
     else if(inv<=0){hp--;inv=1.2;if(hp===0){refresh();finish(o.entry);return;}}
    }
   }
   objects=objects.filter(o=>{if(o.collected||o.x<-45){o.node.remove();return false;}return true;});
   refresh();raf=requestAnimationFrame(tick);
  }
  start.onclick=again.onclick=begin;
  jumpButton.onclick=jump;track.addEventListener('pointerdown',e=>{if(phase==='play'&&e.isPrimary){e.preventDefault();jump();}});
  jumpButton.addEventListener('keydown',e=>{if((e.key===' '||e.key==='Enter')&&!e.repeat){e.preventDefault();jump();}});
  start.focus({preventScroll:true});
 }
};
