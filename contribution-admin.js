'use strict';
(()=> {
const dashboard=document.getElementById('dashboard'),panel=document.getElementById('contribution-admin'),list=document.getElementById('contrib-admin-list'),summary=document.getElementById('contrib-admin-summary'),filter=document.getElementById('contrib-admin-filter'),more=document.getElementById('contrib-admin-more'),refresh=document.getElementById('contrib-admin-refresh'),status=document.getElementById('contrib-admin-status');
let revision=0,next=null,loading=false,visible=false;
const labels={pending:'未確認',hold:'要確認・保留',approved:'反映済み',rejected:'不採用',duplicate:'重複'};
function node(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
async function call(path,body){
 const response=await fetch(path,{method:body?'POST':'GET',credentials:'same-origin',cache:'no-store',...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const d=await response.json();if(!response.ok){const e=Error(d.error||'通信エラー');e.status=response.status;throw e;}return d;
}
function reset(){revision++;loading=false;next=null;list.replaceChildren();summary.textContent='';status.textContent='';more.hidden=true;}
function controls(){refresh.disabled=loading;filter.disabled=loading;more.disabled=loading;for(const b of list.querySelectorAll('button,select,textarea'))b.disabled=loading;}
const stamp=t=>new Date(t*1000).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});
function draw(c){
 const card=node('article',undefined,'card');const row=node('div',undefined,'row');row.append(node('strong',c.name===null?'匿名':c.name),node('span',labels[c.status]||c.status,'badge'));card.append(row,node('p',(c.category&&c.category!=='未選択'?c.category+' ・ ':'')+stamp(c.created_at),'muted'),node('p','受付番号：'+c.id,'muted'));
 if(c.body)card.append(node('p',c.body,'body'));
 const files=c.images||[],active=files.filter(i=>i.deleted_at===null);
 if(files.length){
   const d=node('details');d.append(node('summary','添付画像 '+active.length+'枚'+(active.length<files.length?'（保管期限終了 '+(files.length-active.length)+'枚）':'')));
   const grid=node('div',undefined,'contrib-image-grid');
   d.addEventListener('toggle',()=>{if(!d.open||grid.children.length)return;
    for(const [i,img] of active.entries()){
      const link=node('a');link.href='/api/admin/contributions/image/'+img.id;link.target='_blank';link.rel='noopener noreferrer';
      const preview=node('img');preview.alt='画像 '+(i+1);preview.loading='lazy';preview.src=link.href;
      link.append(preview,node('span','画像 '+(i+1)+'を別画面で開く'));grid.append(link);
    }
   });d.append(grid);card.append(d);
 }
 if(c.reviewed_at)card.append(node('p','確認終了：'+stamp(c.reviewed_at),'muted'));
 if(c.review_note)card.append(node('p','確認メモ：'+c.review_note,'body'));
 if(!['pending','hold'].includes(c.status))return card;
 const f=node('form',undefined,'contrib-review'),l=node('label','確認結果');const select=node('select');select.setAttribute('aria-label','確認結果');for(const value of ['pending','hold','approved','duplicate','rejected']){const o=node('option',labels[value]);o.value=value;select.append(o);}select.value=c.status;l.append(select);
 const note=node('textarea');note.maxLength=2000;note.placeholder='照合した項目・矛盾・確認理由・反映箇所など';note.value=c.review_note||'';note.setAttribute('aria-label','非公開の確認メモ');
 const btn=node('button','確認結果を保存');btn.type='submit';f.append(l,note,btn);
 f.onsubmit=async e=>{
  e.preventDefault();if(loading)return;const target=select.value;
  if(['approved','duplicate','rejected'].includes(target)&&!confirm(target==='approved'?'攻略サイトへの反映が完了した情報のみ「反映済み」にしてください。保存後、30日を経過した画像は削除対象になります。よろしいですか？':'確認終了として保存します。保存後、30日を経過した画像は削除対象になります。よろしいですか？'))return;
  const v=revision;loading=true;controls();
  try{await call('/api/admin/contributions/review',{id:c.id,status:target,note:note.value});if(v!==revision)return;loading=false;await load(false);status.textContent='確認結果を保存しました。';}
  catch(error){if(v!==revision)return;if(error.status===401)reset();status.textContent=error.message;}
  finally{if(v===revision){loading=false;controls();}}
 };
 card.append(f);return card;
}
async function load(append=false){
 if(!visible||loading)return;loading=true;controls();const v=revision;
 status.textContent='情報提供を読み込んでいます…';
 try{
  const q=new URLSearchParams({status:filter.value});if(append&&next)q.set('before',next);
  const d=await call('/api/admin/contributions?'+q);if(v!==revision||!visible)return;
  const count=Object.fromEntries(d.counts.map(x=>[x.status,x.count]));
  summary.textContent='未確認 '+(count.pending||0)+'件／保留 '+(count.hold||0)+'件 · '+(d.imagesConfigured?'画像保管 '+(d.bytes/1e9).toFixed(3)+' / 8 GB':'画像保管先が未設定（文章のみ受付中）');
  if(d.imagesConfigured&&d.r2Usage){const u=d.r2Usage;summary.textContent+=' · 本日の画像書き込み '+u.writes.toLocaleString('ja-JP')+' / '+u.writeLimit.toLocaleString('ja-JP')+'回、読み込み '+u.reads.toLocaleString('ja-JP')+' / '+u.readLimit.toLocaleString('ja-JP')+'回（日本時間9時リセット）';}
  if(!append)list.replaceChildren();for(const c of d.submissions)list.append(draw(c));
  if(!list.children.length)list.append(node('p','該当する投稿はありません。','muted'));
  next=d.next;more.hidden=!next;status.textContent='';
 }catch(e){if(v!==revision)return;if(e.status===401)reset();status.textContent=e.message;}
 finally{if(v===revision){loading=false;controls();}}
}
function sync(){const open=!dashboard.hidden;if(open===visible)return;visible=open;if(open)load();else reset();}
new MutationObserver(sync).observe(dashboard,{attributes:true,attributeFilter:['hidden']});
filter.onchange=()=>load();refresh.onclick=()=>load();more.onclick=()=>load(true);sync();
})();
