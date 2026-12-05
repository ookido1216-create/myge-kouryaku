'use strict';
const $=id=>document.getElementById(id),form=$('contribution-form'),fileInput=$('images'),nameInput=$('nickname'),send=$('send'),result=$('result');
let files=[],objectURLs=[],imagesAvailable=false,ready=false,sending=false;
const MB=1000000;
function message(text,error=true){result.textContent=text;result.dataset.error=String(error);}
function toggleName(){const named=form.elements.visibility.value==='nickname';$('nickname-wrap').hidden=!named;nameInput.disabled=!named;nameInput.required=named;$('anonymous-info').hidden=named;if(!named)nameInput.value='';}
for(const radio of form.querySelectorAll('input[type=radio]'))radio.addEventListener('change',toggleName);
toggleName();
function renderFiles(){
  for(const url of objectURLs)URL.revokeObjectURL(url);objectURLs=[];
  $('previews').replaceChildren();
  files.forEach((file,i)=>{const wrap=document.createElement('div');wrap.className='preview';const img=document.createElement('img');img.alt='添付画像 '+(i+1);const url=URL.createObjectURL(file);objectURLs.push(url);img.src=url;const b=document.createElement('button');b.type='button';b.textContent='削除';b.setAttribute('aria-label','添付画像 '+(i+1)+' を削除');b.disabled=sending;b.onclick=()=>{files.splice(i,1);renderFiles();};wrap.append(img,b);$('previews').append(wrap);});
}
fileInput.addEventListener('change',()=>{
  const added=Array.from(fileInput.files);fileInput.value='';
  const next=files.concat(added);
  if(next.length>10||next.some(f=>f.size<=0||f.size>5*MB||!['image/png','image/jpeg','image/webp'].includes(f.type))||next.reduce((sum,f)=>sum+f.size,0)>25*MB){$('upload-status').textContent='PNG・JPEG・WebP形式、最大10枚、1枚5MB、合計25MB以内で選び直してください。';return;}
  files=next;$('upload-status').textContent=files.length+'枚を選択しました。';renderFiles();
});
async function status(){
  try{const r=await fetch('/api/contributions/status',{cache:'no-store'});if(!r.ok)throw Error();const d=await r.json();ready=d.textAvailable===true;imagesAvailable=d.imagesAvailable===true;fileInput.disabled=!imagesAvailable||sending;send.disabled=!ready||sending;
    $('upload-status').textContent=imagesAvailable?(files.length?files.length+'枚を選択しました。':'写真を選択できます。'):d.reason==='full'?'画像受付は容量上限のため一時停止中です。文章のみ送信できます。':d.reason==='daily_limit'?'本日の画像受付上限に達しました。日本時間の午前9時に再開します。文章のみ送信できます。':'画像受付は準備中です。文章のみ送信できます。';
  }catch{ready=false;imagesAvailable=false;fileInput.disabled=true;send.disabled=true;$('upload-status').textContent='受付状態を確認できません。時間をおいて再読み込みしてください。';}
}
form.addEventListener('submit',async e=>{
  e.preventDefault();if(!ready||sending)return;
  if(!files.length&&!$('body').value.trim()){message('画像か補足のいずれかを入力してください。');return;}
  if(files.length&&!imagesAvailable){message('現在は画像を受付できません。画像を削除するか、時間をおいてお試しください。');return;}
  const data=new FormData(form);data.delete('images');for(const file of files)data.append('images',file,'screenshot');
  if(form.elements.visibility.value==='anonymous')data.delete('name');
  sending=true;send.disabled=true;fileInput.disabled=true;renderFiles();message('送信中…',false);
  try{
    const response=await fetch('/api/contributions',{method:'POST',body:data,credentials:'same-origin',cache:'no-store'});
    const d=await response.json();if(!response.ok||!d.ok)throw Error(d.error||'受付を完了できませんでした。');
    form.reset();files=[];toggleName();renderFiles();
    message('ご協力ありがとうございます！ 受付番号：'+d.id+'　確認後、攻略情報の追加・更新に活用します。',false);
  }catch(error){message(error.message||'通信に失敗しました。内容はそのまま残っています。');}
  finally{sending=false;renderFiles();await status();}
});
const levels=n=>n>=100?['👑','伝説の開拓者']:n>=30?['📚','攻略の賢者']:n>=10?['🧭','熟練調査員']:['🌱','駆け出し冒険者'];
async function directory(){
  const list=$('contributors-list');
  try{
    const r=await fetch('/cf3-guide-index.json',{cache:'no-cache'});if(!r.ok)throw Error();const {d}=await r.json();if(!d)throw Error();
    const people=new Map();
    for(const [group,records] of Object.entries(d)){
      if(!Array.isArray(records))continue;
      for(const item of records){
        if(!item||typeof item.name!=='string'||!Array.isArray(item.informationCredits))continue;
        for(const c of item.informationCredits){
          if(typeof c.name!=='string'||typeof c.scope!=='string'||!c.name.trim()||!c.scope.trim()||c.name.trim()==='匿名')continue;
          const name=c.name.trim();if(!people.has(name))people.set(name,new Set());
          const kind=['monsters','pets'].includes(group)?'monster-pet':group;
          people.get(name).add(JSON.stringify([kind,item.name,c.scope.trim()]));
        }
      }
    }
    list.replaceChildren();
    for(const [name,facts] of [...people].sort((a,b)=>a[0].localeCompare(b[0],'ja'))){const [icon,rank]=levels(facts.size),card=document.createElement('article');card.className='contributor';const who=document.createElement('div');who.className='who';const title=document.createElement('strong');title.textContent=name;const count=document.createElement('small');count.textContent='採用された情報：'+facts.size+'件';who.append(title,count);const badge=document.createElement('span');badge.className='rank';badge.textContent=icon+' '+rank;card.append(who,badge);list.append(card);}
    if(!people.size)list.textContent='採用された情報の提供者を、順次掲載していきます。';
  }catch{list.textContent='協力者名鑑を読み込めませんでした。時間をおいて再読み込みしてください。';}
}
status();directory();
