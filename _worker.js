const CATEGORIES = ['攻略情報の提供','間違いの報告','質問・その他'];
const STATUSES = ['pending','approved','rejected'];
const PAGE = /^cf3:[\p{L}\p{N}\p{M}_★∞-]{1,128}$/u;
const enc = new TextEncoder();
let schemaReady, replySchemaReady, sessionSchemaReady;
const SESSION_COOKIE='__Host-myge_admin';
const SESSION_TTL=7*86400;

function json(data, status=200, extra={}) {
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
}
function fail(message,status=400){return json({error:message},status);}
function configured(env){return env.DB && typeof env.ADMIN_TOKEN==='string' && /^[\x21-\x7e]{24,200}$/.test(env.ADMIN_TOKEN);}
async function validPassword(value,env){
  if(typeof value!=='string'||value.length<24||value.length>200)return false;
  const a=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(value)));
  const b=new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(env.ADMIN_TOKEN)));
  let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];return diff===0;
}
function hex(bytes){return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
function sessionToken(req){
  const cookies=(req.headers.get('Cookie')||'').split(';').map(s=>s.trim());
  const matches=cookies.filter(s=>s.startsWith(SESSION_COOKIE+'='));
  const value=matches.length===1?matches[0].slice(SESSION_COOKIE.length+1):'';
  return /^[a-f0-9]{64}$/.test(value)?value:null;
}
function sessionCookie(value,age){
  return SESSION_COOKIE+'='+value+'; Path=/; Max-Age='+age+'; Secure; HttpOnly; SameSite=Strict';
}
async function sessionDigest(value,env){
  const key=await crypto.subtle.importKey('raw',enc.encode(env.ADMIN_TOKEN),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('myge-admin-session-v1:'+value))));
}
async function ensureSessionTable(db){
  if(!sessionSchemaReady){
    sessionSchemaReady=db.prepare('CREATE TABLE IF NOT EXISTS admin_sessions (token_digest TEXT PRIMARY KEY, expires_at INTEGER NOT NULL)').run().catch(e=>{sessionSchemaReady=undefined;throw e;});
  }
  await sessionSchemaReady;
}
async function auth(req,env){
  const value=sessionToken(req);
  if(!value)return false;
  await ensureSessionTable(env.DB);
  const digest=await sessionDigest(value,env);
  return !!await env.DB.prepare('SELECT 1 FROM admin_sessions WHERE token_digest=? AND expires_at>?').bind(digest,Math.floor(Date.now()/1000)).first();
}
async function login(req,env){
  let b;try{b=await readJSON(req);}catch{return fail('入力内容を確認してください。');}
  const r=await rate(req,env,'admin-login',8);
  if(!r.allowed)return fail('ログインの試行回数が上限に達しました。時間をおいてください。',429);
  if(!await validPassword(b.password,env))return fail('管理者パスワードを確認してください。',401);
  const now=Math.floor(Date.now()/1000), previous=sessionToken(req);
  const value=hex(crypto.getRandomValues(new Uint8Array(32)));
  await ensureSessionTable(env.DB);
  await env.DB.prepare('DELETE FROM admin_sessions WHERE expires_at<=?').bind(now).run();
  if(previous)await env.DB.prepare('DELETE FROM admin_sessions WHERE token_digest=?').bind(await sessionDigest(previous,env)).run();
  await env.DB.prepare('INSERT INTO admin_sessions(token_digest,expires_at) VALUES(?,?)').bind(await sessionDigest(value,env),now+SESSION_TTL).run();
  return json({ok:true},200,{'Set-Cookie':sessionCookie(value,SESSION_TTL)});
}
async function logout(req,env){
  const value=sessionToken(req);
  if(value){
    await ensureSessionTable(env.DB);
    await env.DB.prepare('DELETE FROM admin_sessions WHERE token_digest=?').bind(await sessionDigest(value,env)).run();
  }
  return json({ok:true},200,{'Set-Cookie':sessionCookie('',0)});
}
async function readJSON(req){
  if(!(req.headers.get('Content-Type')||'').toLowerCase().startsWith('application/json'))throw new Error('JSON');
  if(!req.body)throw new Error('body');
  const reader=req.body.getReader();let n=0;const chunks=[];
  while(true){const {value,done}=await reader.read();if(done)break;n+=value.byteLength;if(n>8192){await reader.cancel();throw new Error('size');}chunks.push(value);}
  const bytes=new Uint8Array(n);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  const body=JSON.parse(new TextDecoder().decode(bytes));
  if(!body||typeof body!=='object'||Array.isArray(body))throw new Error('object');
  return body;
}
async function ensureRateTable(db){
  if(!schemaReady){schemaReady=(async()=>{
    await db.prepare('CREATE TABLE IF NOT EXISTS comment_rate (action TEXT NOT NULL, actor TEXT NOT NULL, bucket INTEGER NOT NULL, hits INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL, PRIMARY KEY(action,actor,bucket))').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS comment_rate_updated ON comment_rate(updated_at)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS comments_page_status ON comments(page_id,status,id)').run();
  })().catch(e=>{schemaReady=undefined;throw e;});}
  await schemaReady;
}
async function ensureReplyTable(db){
  if(!replySchemaReady){
    replySchemaReady=db.prepare("CREATE TABLE IF NOT EXISTS comment_replies (comment_id INTEGER PRIMARY KEY REFERENCES comments(id) ON DELETE CASCADE, body TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run().catch(e=>{replySchemaReady=undefined;throw e;});
  }
  await replySchemaReady;
}
async function actorHash(req,env){
  const ip=req.headers.get('CF-Connecting-IP')||'unknown';
  const day=Math.floor(Date.now()/86400000);
  const key=await crypto.subtle.importKey('raw',enc.encode(env.ADMIN_TOKEN),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const hash=new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('myge-rate-v1:'+day+':'+ip)));
  return Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
}
async function take(db,action,actor,seconds,limit){
  const now=Math.floor(Date.now()/1000), bucket=Math.floor(now/seconds);
  const row=await db.prepare('INSERT INTO comment_rate(action,actor,bucket,hits,updated_at) VALUES(?,?,?,1,?) ON CONFLICT(action,actor,bucket) DO UPDATE SET hits=hits+1,updated_at=excluded.updated_at WHERE hits<? RETURNING hits').bind(action,actor,bucket,now,limit).first();
  return !!row;
}
async function rate(req,env,action,limit){
  await ensureRateTable(env.DB);const actor=await actorHash(req,env);
  // Opportunistic cleanup; no raw IP address is stored by this app.
  if(Math.random()<0.08)await env.DB.prepare('DELETE FROM comment_rate WHERE updated_at<?').bind(Math.floor(Date.now()/1000)-7*86400).run();
  const allowed=await take(env.DB,action,actor,600,limit);
  return {actor,allowed};
}
function normalize(s){return s.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,'').trim();}
function invalidText(s){
  const v=normalize(s);
  return /(?:https?\s*[:：]|www\s*[.．]|(?:[a-z0-9-]+\.)+(?:com|net|org|jp|dev|xyz|io)\b)/i.test(v)
    || /(?:死ね|しねよ|殺すぞ|消えろ|くたばれ|キチガイ|きちがい|ゴミ野郎)/i.test(v)
    || /[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(v)
    || /(?:\+81[\s-]?|0)(?:\d[\s-]?){9,10}(?!\d)/.test(v);
}
function validID(v){return Number.isSafeInteger(v)&&v>0;}
async function api(req,env,url){
  if(!configured(env))return fail('コメント機能の設定を確認中です。',503);
  const path=url.pathname,method=req.method;
  if(method==='POST'&&req.headers.get('Origin')!==url.origin)return fail('アクセス元が正しくありません。',403);
  if(path==='/api/comments'&&method==='GET'){
    const page=url.searchParams.get('page')||'';
    if(!PAGE.test(page))return fail('ページが不明です。');
    await ensureReplyTable(env.DB);
    const {results}=await env.DB.prepare("SELECT c.id,c.name,c.category,c.body,c.created_at,r.body AS reply_body,r.created_at AS reply_created_at,r.updated_at AS reply_updated_at FROM comments c LEFT JOIN comment_replies r ON r.comment_id=c.id WHERE c.page_id=? AND c.status='approved' ORDER BY c.id DESC LIMIT 50").bind(page).all();
    return json({comments:results});
  }
  if(path==='/api/comments'&&method==='POST'){
    let b;try{b=await readJSON(req);}catch{return fail('投稿内容を確認してください。');}
    if(typeof b.page_id!=='string'||!PAGE.test(b.page_id)||!CATEGORIES.includes(b.category)||typeof b.body!=='string'||typeof b.anonymous!=='boolean')return fail('投稿内容を確認してください。');
    if(b.website)return fail('投稿できませんでした。');
    const body=normalize(b.body);
    const name=b.anonymous?'匿名':typeof b.name==='string'?normalize(b.name):'';
    if(!body||Array.from(body).length>1000||!name||Array.from(name).length>30)return fail('名前は30文字以内、本文は1〜1000文字で入力してください。');
    if(invalidText(body)||invalidText(name))return fail('不適切な表現・URL・連絡先などが含まれていないか確認してください。');
    const r=await rate(req,env,'post',3);if(!r.allowed)return fail('連続投稿を制限しています。時間をおいてください。',429);
    if(!await take(env.DB,'post-global','all',600,60))return fail('投稿が混み合っています。時間をおいてください。',429);
    await env.DB.prepare("INSERT INTO comments(page_id,name,category,body,status) VALUES(?,?,?,?,'pending')").bind(b.page_id,name,b.category,body).run();
    return json({ok:true},201);
  }
  if(path==='/api/report'&&method==='POST'){
    let b;try{b=await readJSON(req);}catch{return fail('通報内容を確認してください。');}
    if(!validID(b.id))return fail('コメントが不明です。');
    const present=await env.DB.prepare("SELECT id FROM comments WHERE id=? AND status='approved'").bind(b.id).first();
    if(!present)return fail('このコメントは公開されていません。',404);
    const r=await rate(req,env,'report',6);if(!r.allowed)return fail('時間をおいてください。',429);
    if(!await take(env.DB,'report:'+b.id,r.actor,86400,1))return fail('このコメントはすでに通報済みです。',409);
    await env.DB.prepare("UPDATE comments SET report_count=COALESCE(report_count,0)+1 WHERE id=? AND status='approved'").bind(b.id).run();
    return json({ok:true});
  }
  if(path.startsWith('/api/admin/')){
    if(path==='/api/admin/login'&&method==='POST')return login(req,env);
    if(path==='/api/admin/logout'&&method==='POST')return logout(req,env);
    if(!await auth(req,env))return fail('ログインが必要です。',401);
    if(path==='/api/admin/comments'&&method==='GET'){
      const filter=url.searchParams.get('status')||'all';
      const beforeRaw=url.searchParams.get('before');
      const before=beforeRaw===null?Number.MAX_SAFE_INTEGER:Number(beforeRaw);
      const page=url.searchParams.get('page')||'';
      if(!validID(before)||(!STATUSES.includes(filter)&&!['all','reported'].includes(filter))||(page&&!PAGE.test(page)))return fail('選択を確認してください。');
      await ensureReplyTable(env.DB);
      const cols='c.id,c.page_id,c.name,c.category,c.body,c.status,c.created_at,c.report_count,r.body AS reply_body,r.created_at AS reply_created_at,r.updated_at AS reply_updated_at';
      const where=['c.id<?'],params=[before];
      if(filter==='reported')where.push("c.status='approved' AND c.report_count>0");
      else if(filter!=='all'){where.push('c.status=?');params.push(filter);}
      if(page){where.push('c.page_id=?');params.push(page);}
      const {results}=await env.DB.prepare("SELECT "+cols+" FROM comments c LEFT JOIN comment_replies r ON r.comment_id=c.id WHERE "+where.join(' AND ')+" ORDER BY c.id DESC LIMIT 51").bind(...params).all();
      const comments=results.slice(0,50);
      const pages=beforeRaw===null?(await env.DB.prepare("SELECT page_id,COUNT(*) AS total,SUM(CASE WHEN status='pending' THEN 1 ELSE 0 END) AS pending FROM comments GROUP BY page_id ORDER BY MAX(id) DESC").all()).results:undefined;
      return json({comments,next:results.length>50?comments[49].id:null,...(pages!==undefined?{pages}:{})});
    }
    if(path==='/api/admin/reply'&&method==='POST'){
      let b;try{b=await readJSON(req);}catch{return fail('返信内容を確認してください。');}
      if(!validID(b.id)||!['save','delete'].includes(b.action))return fail('返信内容を確認してください。');
      const body=typeof b.body==='string'?normalize(b.body):'';
      if(b.action==='save'&&(!body||Array.from(body).length>1000))return fail('返信は1〜1000文字で入力してください。');
      await ensureReplyTable(env.DB);
      if(b.action==='delete'){
        const result=await env.DB.prepare('DELETE FROM comment_replies WHERE comment_id=?').bind(b.id).run();
        if(!result.meta?.changes)return fail('該当する返信がありません。',404);
        return json({ok:true});
      }
      const reply=await env.DB.prepare("INSERT INTO comment_replies(comment_id,body) SELECT id,? FROM comments WHERE id=? ON CONFLICT(comment_id) DO UPDATE SET body=excluded.body,updated_at=CURRENT_TIMESTAMP RETURNING comment_id,body AS reply_body,created_at AS reply_created_at,updated_at AS reply_updated_at,(SELECT status FROM comments WHERE id=comment_replies.comment_id) AS status").bind(body,b.id).first();
      if(!reply)return fail('該当するコメントがありません。',404);
      return json({ok:true,reply});
    }
    if(path==='/api/admin/moderate'&&method==='POST'){
      let b;try{b=await readJSON(req);}catch{return fail('操作内容を確認してください。');}
      if(!validID(b.id)||!['approve','reject','delete','dismiss'].includes(b.action))return fail('操作内容を確認してください。');
      let result;
      if(b.action==='delete')result=await env.DB.prepare('DELETE FROM comments WHERE id=?').bind(b.id).run();
      else if(b.action==='dismiss')result=await env.DB.prepare('UPDATE comments SET report_count=0 WHERE id=?').bind(b.id).run();
      else result=await env.DB.prepare('UPDATE comments SET status=? WHERE id=?').bind(b.action==='approve'?'approved':'rejected',b.id).run();
      if(!result.meta?.changes)return fail('該当するコメントがありません。',404);
      return json({ok:true});
    }
  }
  return fail('ページが見つかりません。',404);
}
export default {async fetch(request,env){
  const url=new URL(request.url);
  if(url.pathname.startsWith('/api/')){
    try{return await api(request,env,url);}catch(e){console.error('Comments API failure',e?.name||'Error');return fail('現在コメント機能を利用できません。時間をおいてお試しください。',503);}
  }
  const response=await env.ASSETS.fetch(request);
  if(request.method==='GET'&&['/cf3','/cf3.html','/cf3/'].includes(url.pathname)&&response.ok&&(response.headers.get('Content-Type')||'').includes('text/html')){
    return new HTMLRewriter().on('body',{element(e){e.append('<script src="/comments.js?v=2" defer></script>',{html:true});}}).transform(response);
  }
  return response;
}};
