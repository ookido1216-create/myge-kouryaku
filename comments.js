(() => {
  'use strict';
  if(document.getElementById('myge-comments'))return;
  const main=document.querySelector('main');
  if(!main)return;
  const style=document.createElement('style');
  style.textContent=`
    #myge-comments{margin:24px 0;background:#fff;border:1px solid #e4e8f0;border-radius:16px;padding:18px;color:#20283a;overflow-wrap:anywhere}
    #myge-comments h2{font-size:20px;margin:0 0 6px}
    #myge-comments p{margin:8px 0}
    #myge-comments .mc-muted{font-size:13px;color:#667085}
    #myge-comments .mc-list{display:grid;gap:10px;margin:16px 0}
    #myge-comments .mc-entry{background:#f4f6fb;border-radius:10px;padding:12px}
    #myge-comments .mc-entry-head{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px}
    #myge-comments .mc-badge{display:inline-block;padding:3px 8px;border-radius:7px;font-size:12px;font-weight:800;line-height:1.4}
    #myge-comments .mc-confirmed{background:#fce4e2;color:#a51d19;border:1px solid #e7a29d}
    #myge-comments .mc-updated{background:#e4f4e7;color:#176436;border:1px solid #a4cdb0}
    #myge-comments .mc-notice{background:#f0f4e8;color:#39583e;border:1px solid #d2ddc5;border-radius:9px;padding:10px 12px;font-size:13px}
    #myge-comments .mc-meta{font-size:12px;color:#667085}
    #myge-comments .mc-body{white-space:pre-wrap;overflow-wrap:anywhere}
    #myge-comments .mc-admin-reply{margin:12px 0 6px;padding:12px;border-left:3px solid #b99a51;background:#fffdf5;border-radius:8px;color:#203b2b}
    #myge-comments .mc-admin-label{display:inline-block;color:#234a35;background:#e9eed9;padding:3px 8px;border-radius:6px;font-size:13px;font-weight:800}
    #myge-comments .mc-admin-reply .mc-body{margin-bottom:0}
    #myge-comments label{display:block;font-size:14px;font-weight:700;margin-top:12px}
    #myge-comments label.mc-check{display:flex;gap:8px;align-items:center;font-weight:500}
    #myge-comments input:not([type=checkbox]),#myge-comments textarea,#myge-comments select{display:block;width:100%;font:inherit;font-size:16px;box-sizing:border-box;border:1px solid #cbd3e2;border-radius:9px;padding:10px;background:white;color:#20283a}
    #myge-comments textarea{min-height:110px;resize:vertical}
    #myge-comments button{border:0;border-radius:9px;background:#4169e1;padding:11px 14px;color:white;font-size:15px;font-weight:700;cursor:pointer}
    #myge-comments button:disabled{opacity:.55}
    #myge-comments button.mc-report{padding:5px 8px;background:transparent;color:#667085;font-size:12px}
    #myge-comments .mc-trap{position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden}
    #myge-comments details{font-size:13px;color:#475467;margin:14px 0}
    #myge-comments summary{cursor:pointer;font-weight:700}
    #myge-comments [hidden]{display:none!important}
    #mc-status{font-weight:700;font-size:14px;min-height:1.5em}
  `;
  document.head.append(style);
  const panel=document.createElement('section');panel.id='myge-comments';
  panel.innerHTML=`
    <h2>攻略情報・コメント</h2>
    <p class="mc-muted">図鑑への情報提供は <a href="/contribute">情報提供フォーム・撮影ガイド</a> からも受け付けています。</p>
    <p class="mc-notice">コメントは管理人が確認した後に公開されます。攻略サイトに反映された情報には「更新済み」が表示されます。個別の返信がない場合も、公開されたコメントは管理人が確認しております。</p>
    <p class="mc-muted" id="mc-target"></p>
    <div class="mc-list" id="mc-list" aria-live="polite"></div>
    <form id="mc-form">
      <label for="mc-category">投稿の種類</label><select id="mc-category"><option>攻略情報の提供</option><option>間違いの報告</option><option>質問・その他</option></select>
      <label class="mc-check"><input id="mc-anon" type="checkbox" checked> 匿名で投稿する</label>
      <div id="mc-name-wrap" hidden><label for="mc-name">ニックネーム（30文字まで）</label><input id="mc-name" maxlength="30" autocomplete="off" placeholder="冒険者"></div>
      <label for="mc-body">コメント（1,000文字まで）</label><textarea id="mc-body" maxlength="1000" required placeholder="入手方法、進化条件、間違いの報告など"></textarea>
      <div class="mc-trap" aria-hidden="true"><label for="mc-web">入力不要</label><input id="mc-web" tabindex="-1" autocomplete="off"></div>
      <details><summary>投稿ルール・コメントに関するプライバシー</summary>
        <p>本サイトは非公式攻略サイトです。投稿は管理人による確認後に公開し、管理人から返信する場合があります。誹謗中傷、個人情報、宣伝・URL、無断転載、虚偽情報、迷惑行為は禁止です。未確認情報はその旨を明記してください。不適切な投稿は非公開・削除する場合があります。</p>
        <p>公開するのは投稿名（匿名の場合は「匿名」）、投稿内容・種類・日時です。メールアドレスや本名などの入力は不要です。投稿はCloudflareのデータベースに保存します。荒らし防止のため、接続元IPアドレスから日ごとに変わる鍵付き識別子を生成し、投稿・通報回数とともに記録します。本機能のデータベースに生のIPアドレスは保存しません。古い制限記録は定期的に削除します。Cloudflare自体の通信・運用データの取扱いは同社のプライバシーポリシーをご確認ください。</p>
        <p>公開済みの投稿は「通報」から報告できます。削除希望・訂正希望は対象ページの「間違いの報告」から、対象の投稿番号を添えてご連絡ください。</p>
      </details>
      <label class="mc-check"><input id="mc-agree" type="checkbox" required> 投稿ルールを確認しました</label>
      <p><button id="mc-submit" type="submit">コメントを投稿する</button></p>
      <p id="mc-status" role="status"></p>
      <p class="mc-muted">投稿はすぐには公開されません。管理人が確認し、承認してから公開します。</p>
    </form>`;
  main.append(panel);
  const $=id=>document.getElementById(id);
  let lastPage='',revision=0,posting=false;
  function currentPage(){
    const raw=location.hash.slice(1);
    let key;try{key=decodeURIComponent(raw)||'stages';}catch{return null;}
    key=key.split('~monster~')[0];
    if(key==='search'||key.startsWith('search=')||!/^[\p{L}\p{N}\p{M}_★∞-]{1,128}$/u.test(key))return null;
    return 'cf3:'+key;
  }
  function title(){
    const key=(currentPage()||'cf3:stages').slice(4);
    const data=window.CF3;
    if(data){for(const value of Object.values(data)){if(Array.isArray(value)){const match=value.find(x=>x&&x.id===key);if(match)return match.name;}}}
    return ({stages:'ステージ攻略',monsters:'魔物図鑑',pets:'ペット図鑑',items:'アイテム図鑑',equipment:'装備・武器',materials:'素材一覧',evolve:'進化一覧',facility:'施設一覧',beginner:'初心者ガイド',tips:'お役立ち情報・小技',guild:'ギルド',fortune:'今日の魔物占い',recommend:'おすすめ周回装備',companions:'仲間図鑑',visitors:'訪問者',fishing:'釣り図鑑'})[key]||document.querySelector('#content h1')?.textContent||'チビファンタジー3';
  }
  function el(tag,text,cls){const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(cls)node.className=cls;return node;}
  async function api(url,options){const r=await fetch(url,{cache:'no-store',...options});let d;try{d=await r.json();}catch{throw Error('コメント機能を読み込めませんでした。');}if(!r.ok)throw Error(d.error||'通信に失敗しました。');return d;}
  async function load(){
    const page=currentPage(),v=++revision;
    panel.hidden=!page;
    if(!page){lastPage='';$('mc-form').reset();$('mc-name-wrap').hidden=true;$('mc-name').required=false;return;}
    if(lastPage&&lastPage!==page){$('mc-form').reset();$('mc-name-wrap').hidden=true;$('mc-name').required=false;$('mc-status').textContent='';}
    lastPage=page;$('mc-target').textContent=title()+' への情報提供・訂正';
    $('mc-list').replaceChildren(el('p','コメントを読み込み中…','mc-muted'));
    try{
      const d=await api('/api/comments?page='+encodeURIComponent(page));if(v!==revision)return;
      const list=$('mc-list');list.replaceChildren();
      if(!d.comments.length){list.append(el('p','まだ公開されたコメントはありません。情報提供をお待ちしています。','mc-muted'));return;}
      for(const c of d.comments){
        const box=el('article',undefined,'mc-entry');
        const head=el('div',undefined,'mc-entry-head');
        head.append(el('strong',c.name),el('span','✓ 管理人確認済み','mc-badge mc-confirmed'));
        if(Number(c.guide_updated)===1)head.append(el('span','✓ 更新済み','mc-badge mc-updated'));
        box.append(head,el('p',c.category+' ・ No.'+c.id+' ・ '+formatDate(c.created_at),'mc-meta'),el('p',c.body,'mc-body'));
        if(typeof c.reply_body==='string'&&c.reply_body){
          const reply=el('section',undefined,'mc-admin-reply');
          reply.append(el('strong','管理人からの返信','mc-admin-label'),el('p',formatDate(c.reply_updated_at||c.reply_created_at),'mc-meta'),el('p',c.reply_body,'mc-body'));
          box.append(reply);
        }
        const report=el('button','通報','mc-report');report.type='button';
        report.addEventListener('click',async()=>{if(!confirm('この投稿を管理者に報告しますか？'))return;report.disabled=true;try{await api('/api/report',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:c.id})});report.textContent='通報済み';}catch(e){report.disabled=false;alert(e.message);}});
        box.append(report);list.append(box);
      }
    }catch(e){if(v===revision)$('mc-list').replaceChildren(el('p',e.message,'mc-muted'));}
  }
  function formatDate(date){const dt=new Date(String(date||'').replace(' ','T')+'Z');return isNaN(dt)?'':dt.toLocaleString('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'});}
  $('mc-anon').addEventListener('change',()=>{$('mc-name-wrap').hidden=$('mc-anon').checked;$('mc-name').required=!$('mc-anon').checked;});
  $('mc-form').addEventListener('submit',async e=>{
    e.preventDefault();const page=currentPage();if(posting||!page)return;
    posting=true;$('mc-submit').disabled=true;$('mc-status').textContent='送信中…';
    try{
      await api('/api/comments',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({page_id:page,anonymous:$('mc-anon').checked,name:$('mc-anon').checked?'':$('mc-name').value,category:$('mc-category').value,body:$('mc-body').value,website:$('mc-web').value})});
      if(page===currentPage()){$('mc-form').reset();$('mc-name-wrap').hidden=true;$('mc-name').required=false;$('mc-status').textContent='情報提供ありがとうございます。管理人の確認後に公開されます。';}
    }catch(e){if(page===currentPage())$('mc-status').textContent=e.message;}
    finally{posting=false;$('mc-submit').disabled=false;}
  });
  window.addEventListener('hashchange',load);load();
})();
