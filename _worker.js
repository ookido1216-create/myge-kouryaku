const CATEGORIES = ['攻略情報の提供','間違いの報告','質問・その他'];
const STATUSES = ['pending','approved','rejected'];
const PAGE = /^cf3:[\p{L}\p{N}\p{M}_★∞-]{1,128}$/u;
const enc = new TextEncoder();
let schemaReady, replySchemaReady, sessionSchemaReady, guideUpdateSchemaReady;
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
async function ensureGuideUpdateTable(db){
  if(!guideUpdateSchemaReady){
    guideUpdateSchemaReady=db.prepare("CREATE TABLE IF NOT EXISTS comment_guide_updates (comment_id INTEGER PRIMARY KEY REFERENCES comments(id) ON DELETE CASCADE, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)").run().catch(e=>{guideUpdateSchemaReady=undefined;throw e;});
  }
  await guideUpdateSchemaReady;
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
// Private information contributions. Images are never served by ASSETS.
const CONTRIBUTION_LIMIT=8_000_000_000, MAX_IMAGE=5_000_000, MAX_UPLOAD=25_000_000;
// Conservative daily ceilings stay well below either R2 monthly free allowance,
// including billing cycles that span UTC date boundaries. All R2 put/get attempts
// must reserve their units in D1 before calling R2. Deletions are free.
const R2_WRITE_DAILY_LIMIT=5_000, R2_READ_DAILY_LIMIT=50_000;
const CONTRIB_CATEGORIES=['未選択','装備・アイテム','魔物・ペット','進化・合成','ステージ・周回','施設・作成','釣り・その他','間違いの報告'];
let contribSchemaReady;
async function contribSchema(db){
  if(!contribSchemaReady)contribSchemaReady=db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS contributions (id TEXT PRIMARY KEY, name TEXT, category TEXT NOT NULL, body TEXT NOT NULL, status TEXT NOT NULL, created_at INTEGER NOT NULL, reviewed_at INTEGER, review_note TEXT NOT NULL DEFAULT '', reserved_bytes INTEGER NOT NULL DEFAULT 0)"),
    db.prepare("CREATE TABLE IF NOT EXISTS contribution_images (id TEXT PRIMARY KEY, contribution_id TEXT NOT NULL REFERENCES contributions(id), sha256 TEXT NOT NULL UNIQUE, object_key TEXT NOT NULL UNIQUE, mime TEXT NOT NULL, size INTEGER NOT NULL, deleted_at INTEGER)"),
    db.prepare("CREATE INDEX IF NOT EXISTS contributions_review ON contributions(status,created_at)"),
    db.prepare("CREATE INDEX IF NOT EXISTS contribution_images_parent ON contribution_images(contribution_id)"),
    db.prepare("CREATE INDEX IF NOT EXISTS contributions_storage ON contributions(reserved_bytes) WHERE reserved_bytes>0"),
    db.prepare("CREATE TABLE IF NOT EXISTS contribution_r2_usage (utc_day INTEGER PRIMARY KEY, write_attempts INTEGER NOT NULL DEFAULT 0, read_attempts INTEGER NOT NULL DEFAULT 0)")
  ]).catch(e=>{contribSchemaReady=undefined;throw e;});
  await contribSchemaReady;
}
const contribNow=()=>Math.floor(Date.now()/1000);
const r2Day=()=>Math.floor(Date.now()/86400000);
async function r2Usage(db){
  const day=r2Day(),row=await db.prepare('SELECT write_attempts,read_attempts FROM contribution_r2_usage WHERE utc_day=?').bind(day).first();
  return {writes:Number(row?.write_attempts??0),reads:Number(row?.read_attempts??0),writeLimit:R2_WRITE_DAILY_LIMIT,readLimit:R2_READ_DAILY_LIMIT,resetAt:(day+1)*86400};
}
async function reserveR2Ops(db,kind,count){
  // A single serialized SQLite upsert ensures concurrent submissions cannot exceed
  // the ceiling. Never refund attempts: a failed operation can still be billable.
  const isWrite=kind==='write';
  if(!isWrite&&kind!=='read')throw Error('invalid operation');
  const limit=isWrite?R2_WRITE_DAILY_LIMIT:R2_READ_DAILY_LIMIT;
  if(!Number.isSafeInteger(count)||count<1||count>limit)return false;
  const column=isWrite?'write_attempts':'read_attempts';
  const row=await db.prepare('INSERT INTO contribution_r2_usage(utc_day,write_attempts,read_attempts) VALUES (?,?,?) ON CONFLICT(utc_day) DO UPDATE SET '+column+'='+column+'+excluded.'+column+' WHERE '+column+'+excluded.'+column+'<=? RETURNING utc_day').bind(r2Day(),isWrite?count:0,isWrite?0:count,limit).first();
  return !!row;
}
const randomID=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const contribID=v=>typeof v==='string'&&/^[a-f0-9]{32}$/.test(v);
function imageMime(bytes){
  if(bytes.length>=24&&bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71&&bytes[4]===13&&bytes[5]===10&&bytes[6]===26&&bytes[7]===10&&bytes[12]===73&&bytes[13]===72&&bytes[14]===68&&bytes[15]===82)return 'image/png';
  if(bytes.length>=4&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217)return 'image/jpeg';
  if(bytes.length>=20&&String.fromCharCode(...bytes.slice(0,4))==='RIFF'&&String.fromCharCode(...bytes.slice(8,12))==='WEBP'&&['VP8 ','VP8L','VP8X'].includes(String.fromCharCode(...bytes.slice(12,16))))return 'image/webp';
  return null;
}
async function contributionUsage(db){
  const row=await db.prepare('SELECT COALESCE(SUM(reserved_bytes),0) AS bytes FROM contributions WHERE reserved_bytes>0').first();
  return Number(row.bytes);
}
async function cleanupContributions(env){
  if(!env.CONTRIBUTION_IMAGES)return;
  const now=contribNow(),db=env.DB;
  // Expired completed submissions and abandoned uploads only. Pending and held evidence stays intact.
  const {results}=await db.prepare("SELECT id,status FROM contributions WHERE reserved_bytes>0 AND ((status IN ('approved','rejected','duplicate') AND reviewed_at<=?) OR (status IN ('uploading','failed') AND created_at<=?)) ORDER BY created_at LIMIT 2").bind(now-30*86400,now-3600).all();
  for(const c of results){
    const imgs=(await db.prepare('SELECT id,object_key FROM contribution_images WHERE contribution_id=? AND deleted_at IS NULL').bind(c.id).all()).results;
    if(imgs.length)await env.CONTRIBUTION_IMAGES.delete(imgs.map(i=>i.object_key));
    // Release capacity only after storage confirms deletion. Keep hashes of reviewed evidence.
    const failed=['uploading','failed'].includes(c.status);
    await db.batch([
      failed?db.prepare('DELETE FROM contribution_images WHERE contribution_id=?').bind(c.id):db.prepare('UPDATE contribution_images SET deleted_at=? WHERE contribution_id=? AND deleted_at IS NULL').bind(now,c.id),
      db.prepare("UPDATE contributions SET reserved_bytes=0,status=CASE WHEN status='uploading' THEN 'failed' ELSE status END WHERE id=?").bind(c.id)
    ]);
  }
}
async function multipartBounded(req){
  const ct=req.headers.get('Content-Type')||'';
  if(!/^multipart\/form-data\s*;/i.test(ct)||!req.body)throw Error('form');
  const header=req.headers.get('Content-Length');
  if(header!==null&&(!/^\d+$/.test(header)||Number(header)>MAX_UPLOAD+100_000))throw Error('size');
  let bytes=0;
  const bounded=req.body.pipeThrough(new TransformStream({transform(chunk,controller){bytes+=chunk.byteLength;if(bytes>MAX_UPLOAD+100_000)throw Error('size');controller.enqueue(chunk);}}));
  return new Response(bounded,{headers:{'Content-Type':ct}}).formData();
}
async function contributionPost(req,env){
  const db=env.DB,r=await rate(req,env,'contribution',4);
  if(!r.allowed||!await take(db,'contribution-day',r.actor,86400,12)||!await take(db,'contribution-global','all',600,40))return fail('投稿が混み合っています。時間をおいてお試しください。',429);
  let f;try{f=await multipartBounded(req);}catch{return fail('入力内容と画像の容量（合計25MB以内）をご確認ください。',400);}
  if(f.get('website')||f.get('agree')!=='yes')return fail('投稿ルールをご確認ください。');
  const anonymous=f.get('visibility'),category=f.get('category')??'未選択',raw=f.get('body'),rawName=f.get('name');
  if(!['nickname','anonymous'].includes(anonymous)||!CONTRIB_CATEGORIES.includes(category)||typeof raw!=='string'||(anonymous==='nickname'&&typeof rawName!=='string'))return fail('入力内容をご確認ください。');
  const name=anonymous==='anonymous'?null:normalize(rawName),body=normalize(raw);
  if(name!==null&&(!name||Array.from(name).length>30||invalidText(name)))return fail('ニックネームは30文字以内で、個人情報・URLを含めず入力してください。');
  if(Array.from(body).length>2000||invalidText(body))return fail('補足は2000文字以内で、個人情報・URL・不適切な表現を含めず入力してください。');
  const files=f.getAll('images').filter(v=>!(typeof v!=='string'&&v.size===0&&v.name===''));
  if(!body&&!files.length)return fail('画像または補足を入力してください。');
  if(files.length>10||files.some(v=>typeof v==='string'||v.size<=0||v.size>MAX_IMAGE))return fail('画像は10枚まで、1枚5MB以内です。');
  let total=0;for(const file of files)total+=file.size;
  if(total>MAX_UPLOAD)return fail('画像の合計容量は25MB以内です。');
  if(files.length&&!env.CONTRIBUTION_IMAGES)return fail('画像受付は準備中です。補足のみの投稿をご利用ください。',503);
  const id=randomID(),now=contribNow(),images=[],seen=new Set();
  for(const file of files){
    const bytes=new Uint8Array(await file.arrayBuffer()),mime=imageMime(bytes);
    if(!mime)return fail('PNG・JPEG・WebPの画像をご利用ください。');
    const hash=hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
    if(seen.has(hash))return fail('同じ画像が複数選ばれています。',409);
    seen.add(hash);
    const imageId=randomID();
    images.push({id:imageId,hash,mime,key:'contributions/'+id+'/'+imageId,file});
  }
  if(images.length){
    const checks=await db.batch(images.map(i=>db.prepare('SELECT 1 FROM contribution_images WHERE sha256=?').bind(i.hash)));
    if(checks.some(result=>result.results?.length))return fail('すでに受け付けた画像が含まれています。新しい画像のみ選択してください。',409);
    try{await cleanupContributions(env);}catch{ /* leave reserved capacity unchanged */ }
  }
  // Serialized SQLite write atomically reserves capacity even for concurrent requests.
  const row=await db.prepare("INSERT INTO contributions(id,name,category,body,status,created_at,reserved_bytes) SELECT ?,?,?,?, ?,?,? WHERE ?=0 OR COALESCE((SELECT SUM(reserved_bytes) FROM contributions WHERE reserved_bytes>0),0)+?<=? RETURNING id").bind(id,name,category,body,images.length?'uploading':'pending',now,total,total,total,CONTRIBUTION_LIMIT).first();
  if(!row)return fail('画像保管容量の上限に達したため、画像受付を一時停止しています。',507);
  if(!images.length)return json({ok:true,id},201);
  try{
    // Reserve all image write attempts before uploading anything to R2.
    // An over-limit submission has no manifest or objects, so release only its capacity.
    if(!await reserveR2Ops(db,'write',images.length)){
      await db.prepare("DELETE FROM contributions WHERE id=? AND status='uploading'").bind(id).run();
      return fail('本日の画像受付上限に達しています。日本時間の午前9時以降に再度お試しください。文章だけの投稿は引き続きご利用いただけます。',429);
    }
    // Record the complete manifest before writing an object, so failures can be cleaned safely.
    await db.batch(images.map(i=>db.prepare('INSERT INTO contribution_images(id,contribution_id,sha256,object_key,mime,size) VALUES(?,?,?,?,?,?)').bind(i.id,id,i.hash,i.key,i.mime,i.file.size)));
    for(const i of images)await env.CONTRIBUTION_IMAGES.put(i.key,i.file.stream(),{httpMetadata:{contentType:i.mime}});
    const updated=await db.prepare("UPDATE contributions SET status='pending' WHERE id=? AND status='uploading' RETURNING id").bind(id).first();
    if(!updated)throw Error('upload expired');
  }catch(e){
    // Retain reservations on uncertain storage failures. Cleanup can retry safely.
    try{await db.prepare("UPDATE contributions SET status='failed' WHERE id=? AND status='uploading'").bind(id).run();}catch{}
    return fail('画像の受付を完了できませんでした。時間をおいて再度お試しください。',503);
  }
  return json({ok:true,id},201);
}
async function contributionAPI(req,env,url){
  const db=env.DB,path=url.pathname,method=req.method;
  if(path.startsWith('/api/admin/')&&!await auth(req,env))return fail('ログインが必要です。',401);
  await contribSchema(db);
  if(path==='/api/contributions/status'&&method==='GET'){
    let bytes=await contributionUsage(db);const available=!!env.CONTRIBUTION_IMAGES;
    if(available&&bytes>=CONTRIBUTION_LIMIT){try{await cleanupContributions(env);bytes=await contributionUsage(db);}catch{}}
    const usage=available?await r2Usage(db):null;
    const reason=!available?'setup':bytes>=CONTRIBUTION_LIMIT?'full':usage.writes>=usage.writeLimit?'daily_limit':null;
    return json({textAvailable:true,imagesAvailable:reason===null,reason});
  }
  if(path==='/api/contributions'&&method==='POST')return contributionPost(req,env);
  if(path==='/api/admin/contributions'&&method==='GET'){
    try{await cleanupContributions(env);}catch{}
    const filter=url.searchParams.get('status')||'open';
    if(!['open','pending','hold','approved','rejected','duplicate','all'].includes(filter))return fail('状態が不明です。');
    const before=url.searchParams.get('before');
    if(before!==null&&!contribID(before))return fail('受付番号が不明です。');
    let where="status NOT IN ('uploading','failed')",args=[];
    if(filter==='open')where+=" AND status IN ('pending','hold')";
    else if(filter!=='all'){where+=' AND status=?';args.push(filter);}
    if(before){const row=await db.prepare('SELECT created_at,id FROM contributions WHERE id=?').bind(before).first();if(!row)return fail('受付番号が不明です。');where+=' AND (created_at<? OR (created_at=? AND id<?))';args.push(row.created_at,row.created_at,row.id);}
    const {results}=await db.prepare('SELECT id,name,category,body,status,created_at,reviewed_at,review_note FROM contributions WHERE '+where+' ORDER BY created_at DESC,id DESC LIMIT 21').bind(...args).all();
    const submissions=results.slice(0,20);
    if(submissions.length){
      const result=await db.prepare('SELECT id,contribution_id,mime,size,deleted_at FROM contribution_images WHERE contribution_id IN ('+submissions.map(()=>'?').join(',')+') ORDER BY rowid').bind(...submissions.map(c=>c.id)).all();
      for(const c of submissions)c.images=result.results.filter(i=>i.contribution_id===c.id);
    }
    const counts=(await db.prepare("SELECT status,COUNT(*) AS count FROM contributions WHERE status IN ('pending','hold') GROUP BY status").all()).results;
    return json({submissions,next:results.length>20?submissions[19].id:null,counts,bytes:await contributionUsage(db),limit:CONTRIBUTION_LIMIT,imagesConfigured:!!env.CONTRIBUTION_IMAGES,r2Usage:await r2Usage(db)});
  }
  if(path.startsWith('/api/admin/contributions/image/')&&method==='GET'){
    const id=path.split('/').pop();
    if(!contribID(id)||!env.CONTRIBUTION_IMAGES)return fail('画像がありません。',404);
    const img=await db.prepare("SELECT i.object_key,i.mime FROM contribution_images i JOIN contributions c ON c.id=i.contribution_id WHERE i.id=? AND i.deleted_at IS NULL AND c.status NOT IN ('uploading','failed')").bind(id).first();
    if(!img)return fail('画像がありません。',404);
    if(!await reserveR2Ops(db,'read',1))return fail('安全のため本日の画像読み込み上限に達しました。日本時間の午前9時以降に再度お試しください。',429);
    const object=await env.CONTRIBUTION_IMAGES.get(img.object_key);
    if(!object)return fail('画像がありません。',404);
    return new Response(object.body,{headers:{'Content-Type':img.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",'Cross-Origin-Resource-Policy':'same-origin'}});
  }
  if(path==='/api/admin/contributions/review'&&method==='POST'){
    let b;try{b=await readJSON(req);}catch{return fail('入力をご確認ください。');}
    if(!contribID(b.id)||!['pending','hold','approved','rejected','duplicate'].includes(b.status)||typeof b.note!=='string'||b.note.length>2000)return fail('入力をご確認ください。');
    // Closing a submission does NOT publish anything or change a contributor's count.
    const row=await db.prepare("UPDATE contributions SET status=?,review_note=?,reviewed_at=? WHERE id=? AND status IN ('pending','hold') RETURNING id").bind(b.status,normalize(b.note),['pending','hold'].includes(b.status)?null:contribNow(),b.id).first();
    if(!row)return fail('受付済みの投稿が見つからないか、処理が完了しています。',409);
    return json({ok:true});
  }
  return fail('ページが見つかりません。',404);
}

async function poyoAPI(req,env,path){
  if(path==='/api/poyo/start'&&req.method==='POST'){
    const id=Date.now()+'.'+crypto.randomUUID();
    return json({token:id+'.'+await sessionDigest('poyo:'+id,env)});
  }
  if(path!=='/api/poyo'||!['GET','POST'].includes(req.method))return fail('見つかりません。',404);
  const db=env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS poyo_scores (id TEXT PRIMARY KEY,name TEXT NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL)').run();
  if(req.method==='POST'){
    let b;try{b=await readJSON(req);}catch{return fail('入力を確認してください。');}
    const name=typeof b?.name==='string'?normalize(b.name):'';
    if(!name||name.length>16||invalidText(name)||/[\u0000-\u001f]/u.test(name))return fail('ニックネームは連絡先を含めず16文字以内で入力してください。');
    if(!Number.isInteger(b.score)||b.score<0||b.score>300)return fail('記録を確認できませんでした。');
    const parts=typeof b.token==='string'&&b.token.match(/^(\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/);
    if(!parts)return fail('もう一度遊んでください。');
    const id=parts[1]+'.'+parts[2],age=Date.now()-Number(parts[1]);
    if(age<10000||age>86400000||await sessionDigest('poyo:'+id,env)!==parts[3])return fail('もう一度遊んでください。');
    if(!(await rate(req,env,'poyo-score',45)).allowed)return fail('少し時間をおいてください。',429);
    await db.prepare('INSERT OR IGNORE INTO poyo_scores(id,name,score,submitted) VALUES(?,?,?,?)').bind(id,name,b.score,Date.now()).run();
  }
  const {results}=await db.prepare('SELECT name,score FROM poyo_scores ORDER BY score DESC,submitted ASC,id ASC LIMIT 3').all();
  return json({rows:results});
}

async function miniGameAPI(req,env,path){
  const route=path.match(/^\/api\/minigames\/(wolf|fishing)(\/start)?$/);
  if(!route)return fail('見つかりません。',404);
  const game=route[1], db=env.DB;
  if(route[2]){
    if(req.method!=='POST')return fail('見つかりません。',404);
    const id=Date.now()+'.'+crypto.randomUUID();
    return json({token:id+'.'+await sessionDigest('minigame:'+game+':'+id,env)});
  }
  if(!['GET','POST'].includes(req.method))return fail('見つかりません。',404);
  await db.prepare('CREATE TABLE IF NOT EXISTS minigame_scores (game TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,score INTEGER NOT NULL,submitted INTEGER NOT NULL,PRIMARY KEY(game,id))').run();
  if(req.method==='POST'){
    let b;try{b=await readJSON(req);}catch{return fail('入力を確認してください。');}
    const name=typeof b?.name==='string'?normalize(b.name):'';
    if(!name||name.length>16||invalidText(name)||/[\u0000-\u001f]/u.test(name))return fail('ニックネームは連絡先を含めず16文字以内で入力してください。');
    if(!Number.isInteger(b.score)||b.score<0||b.score>(game==='wolf'?10000:1000))return fail('記録を確認できませんでした。');
    const parts=typeof b.token==='string'&&b.token.match(/^(\d{13})\.([a-f0-9-]{36})\.([a-f0-9]{64})$/);
    if(!parts)return fail('もう一度遊んでください。');
    const id=parts[1]+'.'+parts[2],age=Date.now()-Number(parts[1]);
    const minAge=game==='wolf'?Math.max(1000,Math.ceil(b.score*2.2)):Math.max(1000,b.score*3500);
    if(age<minAge||age>86400000||await sessionDigest('minigame:'+game+':'+id,env)!==parts[3])return fail('もう一度遊んでください。');
    if(!(await rate(req,env,'minigame-'+game+'-score',45)).allowed)return fail('少し時間をおいてください。',429);
    await db.prepare('INSERT OR IGNORE INTO minigame_scores(game,id,name,score,submitted) VALUES(?,?,?,?,?)').bind(game,id,name,b.score,Date.now()).run();
  }
  const {results}=await db.prepare('SELECT name,score FROM minigame_scores WHERE game=? ORDER BY score DESC,submitted ASC,id ASC LIMIT 3').bind(game).all();
  return json({rows:results});
}

async function api(req,env,url){
  if(!configured(env))return fail('コメント機能の設定を確認中です。',503);
  const path=url.pathname,method=req.method;
  if(method==='POST'&&req.headers.get('Origin')!==url.origin)return fail('アクセス元が正しくありません。',403);
  if(path.startsWith('/api/poyo'))return poyoAPI(req,env,path);
  if(path.startsWith('/api/minigames/'))return miniGameAPI(req,env,path);
  if(path==='/api/contributions'||path.startsWith('/api/contributions/')||path==='/api/admin/contributions'||path.startsWith('/api/admin/contributions/'))return contributionAPI(req,env,url);
  if(path==='/api/comments'&&method==='GET'){
    const page=url.searchParams.get('page')||'';
    if(!PAGE.test(page))return fail('ページが不明です。');
    await ensureReplyTable(env.DB);
    await ensureGuideUpdateTable(env.DB);
    const {results}=await env.DB.prepare("SELECT c.id,c.name,c.category,c.body,c.created_at,r.body AS reply_body,r.created_at AS reply_created_at,r.updated_at AS reply_updated_at,CASE WHEN u.comment_id IS NULL THEN 0 ELSE 1 END AS guide_updated FROM comments c LEFT JOIN comment_replies r ON r.comment_id=c.id LEFT JOIN comment_guide_updates u ON u.comment_id=c.id WHERE c.page_id=? AND c.status='approved' ORDER BY c.id DESC LIMIT 50").bind(page).all();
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
      await ensureGuideUpdateTable(env.DB);
      const cols='c.id,c.page_id,c.name,c.category,c.body,c.status,c.created_at,c.report_count,r.body AS reply_body,r.created_at AS reply_created_at,r.updated_at AS reply_updated_at,CASE WHEN u.comment_id IS NULL THEN 0 ELSE 1 END AS guide_updated';
      const where=['c.id<?'],params=[before];
      if(filter==='reported')where.push("c.status='approved' AND c.report_count>0");
      else if(filter!=='all'){where.push('c.status=?');params.push(filter);}
      if(page){where.push('c.page_id=?');params.push(page);}
      const {results}=await env.DB.prepare("SELECT "+cols+" FROM comments c LEFT JOIN comment_replies r ON r.comment_id=c.id LEFT JOIN comment_guide_updates u ON u.comment_id=c.id WHERE "+where.join(' AND ')+" ORDER BY c.id DESC LIMIT 51").bind(...params).all();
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
      if(!validID(b.id)||!['approve','reject','delete','dismiss','mark_updated','clear_updated'].includes(b.action))return fail('操作内容を確認してください。');
      if(b.action==='mark_updated'||b.action==='clear_updated'){
        await ensureGuideUpdateTable(env.DB);
        if(b.action==='mark_updated'){
          const row=await env.DB.prepare("INSERT INTO comment_guide_updates(comment_id) SELECT id FROM comments WHERE id=? AND status='approved' ON CONFLICT(comment_id) DO UPDATE SET updated_at=CURRENT_TIMESTAMP RETURNING comment_id").bind(b.id).first();
          if(!row)return fail('公開済みのコメントが見つかりません。',409);
        }else{
          const row=await env.DB.prepare('SELECT id FROM comments WHERE id=?').bind(b.id).first();
          if(!row)return fail('該当するコメントがありません。',404);
          await env.DB.prepare('DELETE FROM comment_guide_updates WHERE comment_id=?').bind(b.id).run();
        }
        return json({ok:true,guide_updated:b.action==='mark_updated'?1:0});
      }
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
    try{return await api(request,env,url);}catch(e){console.error('API failure',e?.name||'Error');return fail('現在投稿機能を利用できません。時間をおいてお試しください。',503);}
  }
  const response=await env.ASSETS.fetch(request);
  if(request.method==='GET'&&['/cf3','/cf3.html','/cf3/'].includes(url.pathname)&&response.ok&&(response.headers.get('Content-Type')||'').includes('text/html')){
    return new HTMLRewriter().on('body',{element(e){e.append('<script src="/comments.js?v=4" defer></script>',{html:true});}}).transform(response);
  }
  return response;
}};
