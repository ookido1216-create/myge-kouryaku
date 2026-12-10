window.mountPoyoTouch = function(panel, image){
 panel.replaceChildren();
 function add(parent,tag,text){
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
 }
 const peek=add(panel,'button','');
 peek.type='button';peek.className='poyo-peek';
 peek.setAttribute('aria-label','ぽよタッチの遊び方を見る');
 peek.append(image);
 peek.onclick=()=>{
  panel.replaceChildren();
  panel.classList.add('poyo-game');
  showGame();
 };
 function showGame(){
  add(panel,'strong','ぽよタッチ');
  add(panel,'p','スタートを押したら、10秒間ぽよを連続タップ！ タップした回数が記録になります。');
  const clock=add(panel,'strong','残り10秒　0回');
  const tap=add(panel,'button','');tap.append(image);
  const label=add(tap,'span','ぽよ');
  tap.disabled=true;
  const form=add(panel,'form','');form.hidden=true;
  const field=add(form,'label','公開するニックネーム ');
  const name=add(field,'input','');name.maxLength=16;name.required=true;
  const submit=add(form,'button','記録を送信する');submit.type='submit';submit.className='poyo-submit';
  const status=add(panel,'p','');status.setAttribute('role','status');
  add(panel,'strong','みんなのランキング TOP3');
  const list=add(panel,'ol','');
  const start=add(panel,'button','スタート');
  let phase='ready',count=0,end=0,token='',timer;
  async function api(action,body){
   const response=await fetch('/api/poyo'+action,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'});
   const data=await response.json();
   if(!response.ok)throw Error(data.error||'通信できませんでした。');
   return data;
  }
  function leaders(rows){
   list.replaceChildren();
   for(const row of rows)add(list,'li',row.name+'　'+row.score+'回');
   if(!rows.length)list.textContent='最初の記録をお待ちしています。';
  }
  api('').then(data=>leaders(data.rows)).catch(()=>{list.textContent='ランキングを読み込めませんでした。';});
  function tick(){
   const seconds=Math.max(0,Math.ceil((end-performance.now())/1000));
   clock.textContent='残り'+seconds+'秒　'+count+'回';
   if(!seconds||!panel.isConnected){
    clearInterval(timer);phase='done';form.hidden=!token;
    status.textContent='終了！ 記録は'+count+'回です。'+(token?'':'ランキングに接続できなかったため、今回は練習記録です。再スタートで再接続できます。');
    label.textContent='終了';tap.disabled=true;
    start.textContent='再スタート';start.disabled=false;
   }
  }
  tap.onclick=()=>{
   if(phase==='playing'){
    if(performance.now()<end)count++;
    tick();
   }
  };
  start.onclick=async()=>{
   if(phase!=='ready'&&phase!=='done')return;
   phase='loading';start.disabled=true;form.hidden=true;status.textContent='準備中…';
   try{token=(await api('/start',{})).token;}catch{token='';}
   if(!panel.isConnected)return;
   tap.disabled=false;submit.disabled=false;count=0;end=performance.now()+10000;phase='playing';
   status.textContent=token?'':'ランキングに接続できないため練習モードです。';
   label.textContent='タップ！';tick();timer=setInterval(tick,100);
  };
  form.onsubmit=async event=>{
   event.preventDefault();if(submit.disabled||phase!=='done')return;
   submit.disabled=true;start.disabled=true;submit.textContent='送信中…';
   try{
    const data=await api('',{token,name:name.value.trim(),score:count});
    leaders(data.rows);form.hidden=true;status.textContent='記録を送信しました！';
   }catch(e){status.textContent=e.message;submit.disabled=false;}
   finally{start.disabled=false;submit.textContent='記録を送信する';}
  };
  start.focus({preventScroll:true});
 }
};
