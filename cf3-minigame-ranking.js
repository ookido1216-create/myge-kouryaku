/* Shared leaderboard for scored mini-games. Existing poyo leaderboard remains unchanged. */
window.CF3MiniRanking = function mountRanking(parent,game,unit){
 const el=(p,t,txt)=>{const x=document.createElement(t);if(txt!==undefined)x.textContent=txt;p.append(x);return x;};
 const panel=el(parent,'section');panel.className='mini-ranking';panel.style.cssText='width:100%;box-sizing:border-box;display:grid;gap:8px;padding:12px;border:1px solid #d5c8ac;border-radius:12px;background:#fffdf4;color:#263b30;font-size:14px;text-align:left';
 el(panel,'strong','みんなのランキング TOP3');
 const list=el(panel,'ol');list.style.cssText='padding-left:24px;margin:0';
 const form=el(panel,'form');form.hidden=true;form.style.cssText='width:100%;box-sizing:border-box';
 const label=el(form,'label','公開するニックネーム（16文字以内）');label.style.display='block';
 const input=el(label,'input');input.required=true;input.maxLength=16;input.autocomplete='nickname';input.style.cssText='display:block;width:100%;box-sizing:border-box;padding:9px;font-size:16px;margin:4px 0 8px';
 const submit=el(form,'button','記録を送信する');submit.type='submit';submit.style.cssText='width:100%;min-height:54px;background:#245437;color:#fff;-webkit-text-fill-color:#fff;font-size:17px;font-weight:800;border-radius:10px;border:1px solid #173a25';
 const status=el(panel,'p','ランキングを読み込み中…');status.setAttribute('role','status');status.style.margin='0';
 let token='',score=null,epoch=0,busy=false;
 const api=async(path,body)=>{const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),5000);try{const res=await fetch('/api/minigames/'+game+path,{...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{cache:'no-store'}),signal:abort.signal});const data=await res.json();if(!res.ok)throw Error(data.error||'通信できませんでした。');return data;}finally{clearTimeout(timer);}};
 const show=rows=>{list.replaceChildren();for(const r of rows.slice(0,3))el(list,'li',r.name+'　'+r.score+unit);if(!rows.length)el(list,'li','最初の記録をお待ちしています。');};
 api('').then(d=>{show(d.rows);if(!epoch)status.textContent='';}).catch(()=>{if(!epoch)status.textContent='ランキングを読み込めませんでした。';});
 async function start(){
  const id=++epoch;token='';score=null;form.hidden=true;busy=false;submit.disabled=false;submit.textContent='記録を送信する';status.textContent='';
  try{const d=await api('/start',{});if(id===epoch)token=d.token||'';}catch{if(id===epoch)status.textContent='通信できないため練習記録になります。';}
 }
 function finish(value){score=Math.max(0,Math.floor(value));form.hidden=!token;submit.disabled=false;status.textContent=token?'記録：'+score+unit+'　名前を送信できます。':'記録：'+score+unit+'（練習記録）';}
 form.onsubmit=async e=>{
  e.preventDefault();if(!token||score===null||busy)return;
  const id=epoch;busy=true;submit.disabled=true;submit.textContent='送信中…';
  try{const d=await api('',{name:input.value.trim(),score,token});if(id!==epoch)return;show(d.rows);token='';form.hidden=true;status.textContent='記録を送信しました！';}
  catch(err){if(id===epoch){status.textContent=err.name==='AbortError'?'通信がタイムアウトしました。再度お試しください。':err.message;submit.disabled=false;}}
  finally{if(id===epoch){busy=false;submit.textContent='記録を送信する';}}
 };
 return {start,finish,isBusy:()=>busy};
};
