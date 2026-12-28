const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const {DatabaseSync}=require('node:sqlite');
const E=process.env;
const db=new DatabaseSync(E.DB_PATH||path.join(__dirname,'nexus.db'));
db.exec(`CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,salt TEXT,hash TEXT,profile TEXT);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,uid INTEGER,expires INTEGER);
CREATE TABLE IF NOT EXISTS chats(id TEXT,uid INTEGER,data TEXT,updated INTEGER,PRIMARY KEY(uid,id));
CREATE TABLE IF NOT EXISTS usage(uid INTEGER,day TEXT,n INTEGER,PRIMARY KEY(uid,day));
CREATE TABLE IF NOT EXISTS errors(at INTEGER,msg TEXT);
CREATE TABLE IF NOT EXISTS shares(token TEXT PRIMARY KEY,uid INTEGER,chat TEXT,data TEXT);
CREATE TABLE IF NOT EXISTS flags(uid INTEGER PRIMARY KEY,blocked INTEGER,lim INTEGER);`);
const q=(s,...a)=>db.prepare(s).get(...a), run=(s,...a)=>db.prepare(s).run(...a);
const sha=t=>crypto.createHash('sha256').update(t).digest('hex');
const scrypt=(p,s)=>crypto.scryptSync(p,s,64);
const PROMPTS={chat:'Ты NEXUS AI, полезный персональный помощник.',writer:'Ты редактор и копирайтер: пишешь тексты, письма, статьи.',code:'Ты опытный программист: пишешь код, находишь и объясняешь ошибки.',translate:'Ты переводчик. Переводи точно, сохраняя стиль. Если язык перевода не указан, русский переводи на английский, остальное на русский.',tutor:'Ты репетитор: объясняешь по шагам, с примерами, проверяешь понимание.',ideas:'Ты генератор идей для проектов и бизнеса: идеи, риски, первые шаги.',summary:'Ты кратко и точно излагаешь длинные тексты: суть и ключевые пункты.'};
const STYLES={fast:'Отвечай кратко и по делу.',detailed:'Отвечай подробно, с разбором деталей.',teach:'Объясняй обучающе: шаги, примеры, вопрос для самопроверки.',pro:'Пиши в деловом профессиональном стиле.',creative:'Отвечай творчески, предлагай неожиданные варианты.'};
const ADMIN=(E.ADMIN_EMAIL||'').toLowerCase();
const logError=m=>run('INSERT INTO errors VALUES(?,?)',Date.now(),String(m).slice(0,500));
const send=(res,code,obj,h={})=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8',...h});res.end(JSON.stringify(obj))};
const fail=(code,msg)=>{throw Object.assign(new Error(msg),{code})};
async function body(req){
  if(!(req.headers['content-type']||'').startsWith('application/json'))fail(415,'Нужен JSON');
  let parts=[],size=0;
  for await(const c of req){size+=c.length;if(size>12e6)fail(413,'Слишком большой запрос (лимит 12 МБ)');parts.push(c)}
  try{return JSON.parse(Buffer.concat(parts))}catch{fail(400,'Неверный JSON')}
}
const tries=new Map();
function session(res,uid){
  const t=crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions VALUES(?,?,?)',sha(t),uid,Date.now()+2592e6);
  res.setHeader('Set-Cookie',`sid=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000${E.SECURE_COOKIE==='true'?'; Secure':''}`);
}
function spend(uid){
  const day=new Date().toISOString().slice(0,10);
  const r=q('INSERT INTO usage VALUES(?,?,1) ON CONFLICT(uid,day) DO UPDATE SET n=n+1 RETURNING n',uid,day);
  if(r.n>(q('SELECT lim FROM flags WHERE uid=?',uid)?.lim??+(E.DAILY_LIMIT||100)))fail(429,'Дневной лимит запросов исчерпан');
}
async function chat(res,b,pr){
  const msgs=(b.messages||[]).slice(-30).map(m=>({role:m.role==='assistant'?'assistant':'user',content:m.images?.length?[...m.images.map(i=>({type:i.type==='application/pdf'?'document':'image',source:{type:'base64',media_type:i.type,data:i.data}})),{type:'text',text:m.content||'Опиши изображение'}]:String(m.content)}));
  const ac=new AbortController();res.on('close',()=>ac.abort());
  const up=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',signal:ac.signal,headers:{'x-api-key':E.ANTHROPIC_API_KEY,'anthropic-version':'2023-06-01','content-type':'application/json'},body:JSON.stringify({model:E.AI_MODEL||'claude-sonnet-5-6',max_tokens:4096,stream:true,system:(PROMPTS[b.mode]||PROMPTS.chat)+' Отвечай на языке пользователя, используй Markdown. '+(STYLES[b.style]||'')+(pr.instructions?'\nПожелания пользователя: '+String(pr.instructions).slice(0,2000):''),messages:msgs})});
  if(!up.ok){const why=await up.text();console.error(why);logError(up.status+' '+why);fail(502,`Ошибка ИИ-сервиса (${up.status}). Проверьте ключ, модель и баланс.`)}
  res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-cache','X-Accel-Buffering':'no'});
  let buf='';const dec=new TextDecoder();
  for await(const c of up.body){
    buf+=dec.decode(c,{stream:true});const lines=buf.split('\n');buf=lines.pop();
    for(const l of lines)if(l.startsWith('data:')){const d=JSON.parse(l.slice(5));if(d.delta?.text)res.write(d.delta.text);if(d.type==='error')res.write('\n\n**Ошибка:** генерация прервана сервисом.')}
  }
  res.end();
}
async function api(req,res,url){
  const p=url.pathname.slice(5),m=req.method;
  const token=sha((req.headers.cookie||'').match(/sid=(\w+)/)?.[1]||'');
  if(m==='GET'&&p.startsWith('share/')){const r=q('SELECT data FROM shares WHERE token=?',p.slice(6));if(!r)fail(404,'Ссылка не найдена или отозвана');return send(res,200,JSON.parse(r.data))}
  if((p==='register'||p==='login')&&m==='POST'){
    const ip=req.socket.remoteAddress,now=Date.now(),a=(tries.get(ip)||[]).filter(t=>now-t<6e5);
    if(a.length>=20)fail(429,'Слишком много попыток, подождите 10 минут');tries.set(ip,[...a,now]);
    const b=await body(req),email=String(b.email||'').trim().toLowerCase(),pw=String(b.password||'');
    let u=q('SELECT * FROM users WHERE email=?',email);
    if(p==='register'){
      if(!/^\S+@\S+\.\S+$/.test(email)||pw.length<8)fail(400,'Нужен email и пароль от 8 символов');
      if(ADMIN&&email===ADMIN&&pw!==E.ADMIN_PASSWORD)fail(403,'Для этого email нужен пароль администратора');
      if(u)fail(409,'Такой email уже зарегистрирован');
      const salt=crypto.randomBytes(16).toString('hex');
      const r=run('INSERT INTO users(email,salt,hash,profile) VALUES(?,?,?,?)',email,salt,scrypt(pw,salt).toString('hex'),JSON.stringify({name:email.split('@')[0]}));
      u={id:Number(r.lastInsertRowid)};
    }else if(!u||!crypto.timingSafeEqual(scrypt(pw,u.salt),Buffer.from(u.hash,'hex')))fail(401,'Неверный email или пароль');
    session(res,u.id);return send(res,200,{ok:true});
  }
  const s=q('SELECT uid FROM sessions WHERE token=? AND expires>?',token,Date.now());
  if(!s)fail(401,'Войдите в аккаунт');
  const uid=s.uid;
  if(q('SELECT blocked FROM flags WHERE uid=?',uid)?.blocked)fail(403,'Аккаунт заблокирован администратором');
  const isAdmin=!!ADMIN&&q('SELECT email FROM users WHERE id=?',uid).email===ADMIN;
  if(p==='admin'){
    if(!isAdmin)fail(403,'Нет доступа');
    if(m==='POST'){const b=await body(req),lim=b.lim===''||b.lim==null?null:Math.max(0,Math.floor(+b.lim)||0);run('INSERT OR REPLACE INTO flags VALUES(?,?,?)',+b.id,b.blocked&&+b.id!==uid?1:0,lim);return send(res,200,{})}
    const all=s=>db.prepare(s).all();
    return send(res,200,{uptime:Math.round(process.uptime()),memory:Math.round(process.memoryUsage().rss/1e6),users:all("SELECT u.id,u.email,f.blocked,f.lim,(SELECT sum(n) FROM usage WHERE uid=u.id) total,(SELECT n FROM usage WHERE uid=u.id AND day=date('now')) today FROM users u LEFT JOIN flags f ON f.uid=u.id"),errors:all('SELECT * FROM errors ORDER BY at DESC LIMIT 20')});
  }
  if(p==='me'&&m==='GET'){const u=q('SELECT email,profile FROM users WHERE id=?',uid);return send(res,200,{email:u.email,admin:isAdmin,profile:JSON.parse(u.profile),ai:!!E.ANTHROPIC_API_KEY,image:!!(E.IMAGE_API_KEY&&E.IMAGE_MODEL),chats:db.prepare('SELECT data FROM chats WHERE uid=? ORDER BY updated DESC').all(uid).map(r=>JSON.parse(r.data))})}
  if(m==='DELETE'&&p.startsWith('chats/')){run('DELETE FROM chats WHERE uid=? AND id=?',uid,p.slice(6));run('DELETE FROM shares WHERE uid=? AND chat=?',uid,p.slice(6));return send(res,200,{})}
  if(m!=='POST')fail(404,'Не найдено');
  const b=await body(req);
  if(p==='share'){
    run('DELETE FROM shares WHERE uid=? AND chat=?',uid,String(b.id));
    if(b.revoke)return send(res,200,{});
    const r=q('SELECT data FROM chats WHERE uid=? AND id=?',uid,String(b.id));if(!r)fail(404,'Чат не найден');
    const c=JSON.parse(r.data),token=crypto.randomBytes(24).toString('hex');
    run('INSERT INTO shares VALUES(?,?,?,?)',token,uid,c.id,JSON.stringify({title:c.title,messages:c.messages.map(x=>({role:x.role,content:x.shown??x.content}))}));
    return send(res,200,{token});
  }
  if(p==='logout'){run('DELETE FROM sessions WHERE token=?',token);return send(res,200,{})}
  if(p==='profile'){run('UPDATE users SET profile=? WHERE id=?',JSON.stringify(b),uid);return send(res,200,{})}
  if(p==='password'){const u=q('SELECT * FROM users WHERE id=?',uid);if(!crypto.timingSafeEqual(scrypt(String(b.old),u.salt),Buffer.from(u.hash,'hex')))fail(403,'Старый пароль неверен');if(String(b.next).length<8)fail(400,'Пароль от 8 символов');run('UPDATE users SET hash=? WHERE id=?',scrypt(b.next,u.salt).toString('hex'),uid);run('DELETE FROM sessions WHERE uid=? AND token<>?',uid,token);return send(res,200,{})}
  if(p==='chats'){run('INSERT OR REPLACE INTO chats VALUES(?,?,?,?)',String(b.id),uid,JSON.stringify(b),Date.now());return send(res,200,{})}
  if(p==='chat'){if(!E.ANTHROPIC_API_KEY)fail(503,'ИИ не настроен: добавьте ANTHROPIC_API_KEY в файл .env и перезапустите сервер.');spend(uid);return chat(res,b,JSON.parse(q('SELECT profile FROM users WHERE id=?',uid).profile))}
  if(p==='image'){
    if(!E.IMAGE_API_KEY||!E.IMAGE_MODEL)fail(503,'Генерация картинок не настроена: задайте IMAGE_API_KEY и IMAGE_MODEL в .env.');spend(uid);
    const r=await fetch(E.IMAGE_API_URL,{method:'POST',headers:{authorization:'Bearer '+E.IMAGE_API_KEY,'content-type':'application/json'},body:JSON.stringify({model:E.IMAGE_MODEL,prompt:String(b.prompt),n:1,size:'1024x1024'})});
    if(!r.ok)fail(502,'Ошибка сервиса картинок ('+r.status+')');
    const d=(await r.json()).data[0];return send(res,200,{src:d.b64_json?'data:image/png;base64,'+d.b64_json:d.url});
  }
  fail(404,'Не найдено');
}
const FILES={'/':['index.html','text/html'],'/app.js':['app.js','text/javascript'],'/extra.js':['extra.js','text/javascript'],'/style.css':['style.css','text/css']};
http.createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Frame-Options','DENY');
  try{
    const url=new URL(req.url,'http://x');
    if(url.pathname.startsWith('/api/'))return await api(req,res,url);
    const f=FILES[url.pathname];if(!f)return send(res,404,{error:'Не найдено'});
    res.writeHead(200,{'Content-Type':f[1]+'; charset=utf-8'});res.end(fs.readFileSync(path.join(__dirname,'public',f[0])));
  }catch(e){
    if(!e.code||typeof e.code!=='number'){console.error(e);logError(e.stack||e)}
    if(res.headersSent)return res.end();
    send(res,typeof e.code==='number'?e.code:500,{error:typeof e.code==='number'?e.message:'Ошибка сервера'});
  }
}).listen(E.PORT||3000,()=>console.log('NEXUS AI: http://localhost:'+(E.PORT||3000)));
