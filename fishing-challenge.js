/* Hidden fishing mini-game. Consecutive catch leaderboard; collection stays local. */
window.mountFishingChallenge = function(panel, entries, getImage){
 'use strict';
 const comments={
  "花びらメダカ": "小さすぎて、おかずにするにはあと100匹ほど必要そうです。",
  "オイカワ": "今夜のおかずが決まりました。あとは誰が焼くかです。",
  "カワムツ": "元気が良すぎます。釣り上げたこちらの方が疲れました。",
  "虹ヤマメ": "きれいすぎて食べるのがもったいない。とりあえず写真を撮りましょう。",
  "ハナミドジョウ": "土の中から引っ越してきました。本人の希望ではありません。",
  "ドロブナ": "泥付きで釣れました。泥の分はサービスだそうです。",
  "ヌマエビ": "今日の夕飯はエビフライです。ただし一口で終了します。",
  "タナゴ": "ほおが赤いですね。釣られて照れているのでしょうか。",
  "アサモヤメダカ": "早起きして釣られるとは、なんとも報われない朝です。",
  "キンブナ": "金色です！ でも残念ながら金貨ではありません。",
  "ギンブナ": "金ではなく銀でした。表彰台なら十分立派です。",
  "マゴイ": "ずいぶん立派なコイです。恋の予感は特にありません。",
  "ニジマス": "塩焼きにしたいところですが、塩を持ってくるのを忘れました。",
  "ワカサギ": "天ぷらにぴったりです。油の準備はできていますか？",
  "コオリハゼ": "冷え冷えです。冷蔵庫に入れる手間が省けました。",
  "ユキワカサギ": "寒い中お疲れさまです。魚の方もそう思っています。",
  "シロマス": "白くてきれいな魚です。焼いたらこんがりします。",
  "ホシイワナ": "星を釣るなんてロマンチックですね。願い事をする前に逃がさないように。",
  "イワシ": "仲間とはぐれてしまったようです。あなたの食卓に転職しました。",
  "サバ": "大きさを聞かれたら、少しくらいサバを読んでも許されるでしょう。",
  "アジ": "アジが釣れた。味はいかほどかな？",
  "メジナ": "ずいぶん渋い顔をしています。釣られたのが不満なのでしょう。",
  "クロソイ": "黒くて強そうです。今日の冒険はこれで終わりにしましょう。"
};
 const fish=[...new Map(entries.map(([name,time,rare])=>[name,{name,rare:!!rare,weight:rare ? 0.45 : 1}])).values()];
 if(!fish.length)return;
 panel.replaceChildren();panel.classList.add('fishing-game','fish-challenge');
 const make=(parent,tag,cls,text)=>{const x=document.createElement(tag);if(cls)x.className=cls;if(text!==undefined)x.textContent=text;parent.append(x);return x;};
 const button=(parent,text)=>{const x=make(parent,'button','fc-primary',text);x.type='button';return x;};
 const pond=make(panel,'div','fc-pond');
 make(pond,'div','fc-shore');make(pond,'span','fc-angler','🎣');
 for(const [x,y] of [[26,43],[65,38],[47,77],[83,88]]){const wave=make(pond,'span','fc-wave');wave.style.left=x+'%';wave.style.top=y+'%';}
 const line=make(pond,'span','fc-line');line.hidden=true;
 const swimmer=make(pond,'div','fc-swimmer','🐟');
 const time=make(pond,'span','fc-time','残り 25秒');
 const metrics=(title,value)=>{const row=make(panel,'div','fc-metrics');make(row,'span','',title);return make(row,'strong','',value);};
 const progressText=metrics('引き寄せゲージ','0%');
 const bar=make(panel,'div','fc-bar');bar.setAttribute('role','progressbar');bar.setAttribute('aria-label','引き寄せゲージ');bar.setAttribute('aria-valuemin','0');bar.setAttribute('aria-valuemax','100');bar.setAttribute('aria-valuenow','0');
 const fill=make(bar,'span','fc-fill');
 const tensionText=metrics('釣り糸の張り','ちょうどいい');
 const gauge=make(panel,'div','fc-tension');make(gauge,'span','fc-target','安全ゾーン');const needle=make(gauge,'span','fc-needle');
 const ticks=make(panel,'div','fc-ticks');make(ticks,'span','','ゆるい');make(ticks,'span','','切れそう！');
 const msg=make(panel,'p','fc-message','');msg.setAttribute('role','status');
 const start=button(panel,'釣りを始める');const reel=button(panel,'長押しで引き寄せる');reel.classList.add('fc-reel');reel.hidden=true;
 const result=make(panel,'div','fc-result');result.hidden=true;
 const rarity=make(result,'p','fc-rarity');const prize=make(result,'div','fc-prize');const rname=make(result,'strong','fc-name');const desc=make(result,'p','fc-desc');const again=button(result,'もう一度釣る');
 const help=make(panel,'p','fc-help','長押しで糸を巻く・離して糸をゆるめる。緑の範囲を保ちながら100%まで引き寄せよう！ 連続で釣れた匹数を競い、失敗時にランキングへ記録を送れます。');
 const counts=make(panel,'div','fc-count');const stats=make(counts,'span','','釣果：0匹');const collection=make(counts,'span','','出会った魚：0 / '+fish.length+'種類');
 let phase='ready',held=false,tension=44,progress=0,elapsed=0,last=0,danger=0,raf=0,catches=0,lure=0,activePointer=null;
 const caught=new Set();let streak=0,lastWin=false;
 const rankingHost=make(panel,'div','');const ranking=window.CF3MiniRanking?.(rankingHost,'fishing','匹');
 const streakText=make(counts,'span','','連続釣果：0匹');const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const pick=()=>{let n=Math.random()*fish.reduce((a,p)=>a+p.weight,0);for(const p of fish){n-=p.weight;if(n<0)return p;}return fish[0];};
 function setFish(target,name){target.replaceChildren();const src=getImage(name);if(src){const img=make(target,'img','fc-fish-image');img.src=src;img.alt=name;img.decoding='async';}else target.textContent='🐟';}
 function message(value){if(msg.textContent!==value)msg.textContent=value;}
 function press(v){held=phase==='play'&&v;reel.classList.toggle('held',held);reel.textContent=held?'巻き取り中… 離すとゆるむ':'長押しで引き寄せる';}
 async function begin(){
  if(phase==='play'||phase==='loading'||ranking?.isBusy()||!panel.isConnected)return;
  phase='loading';rankingHost.hidden=true;start.disabled=again.disabled=true;
  if(!lastWin){streak=0;streakText.textContent='連続釣果：0匹';if(ranking)await ranking.start();}
  if(!panel.isConnected)return;start.disabled=again.disabled=false;
  cancelAnimationFrame(raf);phase='play';held=false;activePointer=null;tension=44;progress=0;elapsed=0;last=0;danger=0;lure=Math.random()*6.28;
  result.hidden=true;start.hidden=true;reel.hidden=false;swimmer.hidden=false;swimmer.textContent='🐟';swimmer.style.left='78%';swimmer.style.top='60%';swimmer.style.transform='translate(-50%,-50%)';line.hidden=false;press(false);
  fill.style.width='0%';progressText.textContent='0%';bar.setAttribute('aria-valuenow','0');needle.style.left='44%';time.textContent='残り 25秒';tensionText.textContent='ちょうどいい';tensionText.style.color='#28713d';
  message('魚がかかった！ 晩ごはんまであと少し！');reel.focus({preventScroll:true});raf=requestAnimationFrame(tick);
 }
 function finish(win,reason,detail){
  phase='done';activePointer=null;press(false);cancelAnimationFrame(raf);reel.hidden=true;line.hidden=true;result.hidden=false;
  lastWin=win;
  if(win){catches++;streak++;const p=pick();const first=!caught.has(p.name);caught.add(p.name);setFish(swimmer,p.name);swimmer.style.left='22%';swimmer.style.top='48%';swimmer.style.transform='translate(-50%,-50%)';rarity.textContent=(p.rare?'👑 レアな魚！':'釣り上げました！')+(first?' ・ 初めての釣果':'');setFish(prize,p.name);rname.textContent=p.name;desc.textContent=comments[p.name]||p.name+'が釣れました！';message('大成功！');}
  else{swimmer.hidden=true;rarity.textContent='釣果なし';prize.textContent='💦';rname.textContent=reason;desc.textContent=detail;message('次こそは！');}
  stats.textContent='釣果：'+catches+'匹';streakText.textContent='連続釣果：'+streak+'匹';collection.textContent='出会った魚：'+caught.size+' / '+fish.length+'種類';
  rankingHost.hidden=false;if(!win)ranking?.finish(streak);again.focus({preventScroll:true});
 }
 function tick(now){
  if(phase!=='play')return;
  if(!panel.isConnected){phase='closed';return;}
  if(document.hidden){last=now;press(false);raf=requestAnimationFrame(tick);return;}
  if(!last)last=now;
  const dt=Math.min(.05,(now-last)/1000);last=now;elapsed+=dt;
  const pull=7*Math.sin(elapsed*2.3+lure)+9*Math.sin(elapsed*.9+lure)+4*Math.sin(elapsed*5);
  tension=Math.max(0,Math.min(100,tension+dt*((held?36:-27)+pull)));
  const safe=tension>=32&&tension<=73;
  if(safe&&held)progress+=dt*28;else if(held&&tension>73&&tension<88)progress+=dt*7;
  if(tension<15)progress=Math.max(0,progress-dt*4);
  danger=tension>=97?danger+dt:Math.max(0,danger-dt*2);progress=Math.min(100,progress);
  needle.style.left=tension+'%';fill.style.width=progress+'%';
  const pct=Math.floor(progress)+'%';if(progressText.textContent!==pct){progressText.textContent=pct;bar.setAttribute('aria-valuenow',String(Math.floor(progress)));}
  const sec='残り '+Math.max(0,Math.ceil(25-elapsed))+'秒';if(time.textContent!==sec)time.textContent=sec;
  tensionText.textContent=tension>=88?'危険！':tension>73?'強すぎ':safe?'ちょうどいい':'ゆるい';tensionText.style.color=tension>=88?'#b52b25':safe?'#28713d':'#7a673c';
  message(tension>=88?'糸が危ない！ 離して！':tension>73?'魚にも休憩が必要です。':tension<32?'お魚が逃げてしまいます！':held?'いい調子！ 引き寄せ中！':'今が巻き取るチャンス！');
  const x=78-progress*.55+(reduced?0:Math.sin(elapsed*7)*2.5),y=61+(reduced?0:Math.sin(elapsed*5+lure)*5);
  swimmer.style.left=x+'%';swimmer.style.top=y+'%';swimmer.style.transform='translate(-50%,-50%) rotate('+(reduced?0:Math.sin(elapsed*6)*8)+'deg)';
  const dx=(x-19)*pond.clientWidth/100,dy=(y-24)*pond.clientHeight/100;line.style.width=Math.hypot(dx,dy)+'px';line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
  if(progress>=100){finish(true);return;}
  if(danger>.65){finish(false,'釣り糸が切れた！','魚は無事です。無事ではないのは、あなたの晩ごはんです。');return;}
  if(elapsed>=25){finish(false,'魚に逃げられた！','どうやら魚にも予定があったようです。');return;}
  raf=requestAnimationFrame(tick);
 }
 start.onclick=begin;again.onclick=begin;
 reel.addEventListener('pointerdown',ev=>{if(phase!=='play'||activePointer!==null||ev.button!==0)return;ev.preventDefault();activePointer=ev.pointerId;reel.setPointerCapture(ev.pointerId);press(true);});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])reel.addEventListener(type,ev=>{if(ev.pointerId===activePointer){activePointer=null;press(false);}});
 reel.addEventListener('keydown',ev=>{if(ev.key===' '||ev.key==='Enter'){ev.preventDefault();press(true);}});
 reel.addEventListener('keyup',ev=>{if(ev.key===' '||ev.key==='Enter'){ev.preventDefault();press(false);}});
 reel.addEventListener('blur',()=>{activePointer=null;press(false);});
};
