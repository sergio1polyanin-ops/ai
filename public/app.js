const $=s=>document.querySelector(s), app=$('#app');
const esc=s=>String(s).replace(/[&<>"']/g,c=>`&#${c.charCodeAt(0)};`);
const MODES={chat:['💬','Чат','Chat'],writer:['✍️','AI Writer'],code:['💻','AI Programmer'],translate:['🌍','AI Translator'],tutor:['🎓','AI Tutor'],ideas:['💡','AI Ideas'],summary:['📄','AI Summarizer'],image:['🎨','AI Image']};
const DICT={ru:{new:'Новый чат',search:'Поиск по переписке',settings:'Настройки',send:'Отправить',stop:'Стоп',ask:'Напишите сообщение… (/ — команды)',empty:'Чем помочь?',fav:'Избранное',recent:'Последние чаты',out:'Выйти'},en:{new:'New chat',search:'Search chats',settings:'Settings',send:'Send',stop:'Stop',ask:'Type a message… (/ for commands)',empty:'How can I help?',fav:'Favorites',recent:'Recent chats',out:'Log out'}};
const CMDS={'/fix':'Найди и исправь ошибки:\n','/tr':'Переведи:\n','/sum':'Кратко перескажи:\n','/explain':'Объясни простыми словами: '};
let me,chats=[],cur,mode='chat',page='chat',ctrl,files=[],find='',rec;
const P=()=>me.profile, t=k=>DICT[P().lang||'ru'][k];
function toast(m){const e=$('#toast');e.textContent=m;e.className='show';clearTimeout(e.t);e.t=setTimeout(()=>e.className='',3500)}
async function api(path,body,method,signal){
  const r=await fetch('/api/'+path,{method:method||(body?'POST':'GET'),headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body),signal});
  if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||'Ошибка '+r.status);
  return path==='chat'?r:r.json();
}
const safe=p=>p.catch(e=>toast(e.message));
const save=c=>safe(api('chats',c));
function md(s){
  return s.split('```').map((part,i)=>{
    if(i%2)return `<pre><button data-a="code">Копировать</button><code>${esc(part.replace(/^[\w+#-]*\n/,''))}</code></pre>`;
    return esc(part).replace(/`([^`\n]+)`/g,'<code>$1</code>').replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\*([^*\n]+)\*/g,'<i>$1</i>').replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g,'<a href="$2" target="_blank" rel="noopener">$1</a>').replace(/^#{1,4} (.+)$/gm,'<b>$1</b>').replace(/^[-*] /gm,'• ').replace(/\n/g,'<br>');
  }).join('');
}
async function boot(){
  if(location.hash.startsWith('#share/'))return shared();
  try{me=await api('me')}catch{return auth()}
  chats=me.chats;look();render();
  if(!me.ai)toast('ИИ не настроен: добавьте ANTHROPIC_API_KEY в .env');
}
function auth(){
  app.innerHTML=`<form class="box center"><div class="logo">NEXUS AI</div><input name="email" type="email" placeholder="Email" required><input name="password" type="password" placeholder="Пароль (от 8 символов)" minlength="8" required><button class="primary" value="login">Войти</button><button value="register">Создать аккаунт</button></form>`;
  app.firstChild.onsubmit=async e=>{e.preventDefault();try{await api(e.submitter.value,Object.fromEntries(new FormData(e.target)));boot()}catch(x){toast(x.message)}};
}
function look(){const p=P(),d=document.documentElement;d.dataset.theme=p.theme||'dark';d.lang=p.lang||'ru';d.style.fontSize=(p.size||16)+'px';if(p.accent)d.style.setProperty('--acc',p.accent)}
const avatar=()=>P().avatar?`<img src="${esc(P().avatar)}" width="24" height="24" alt="">`:'👤';
function list(){
  const hit=c=>(c.title+c.messages.map(m=>m.content).join(' ')).toLowerCase().includes(find.toLowerCase());
  const row=c=>`<div class="item"><button data-a="open" data-id="${c.id}" class="${c===cur?'on':''}">${esc(c.title)}</button><button data-a="star" data-id="${c.id}" title="В избранное">${c.fav?'★':'☆'}</button><button data-a="rename" data-id="${c.id}" title="Переименовать">✎</button><button data-a="del" data-id="${c.id}" title="Удалить">✕</button></div>`;
  const found=chats.filter(hit),fav=found.filter(c=>c.fav);
  $('#list').innerHTML=(fav.length?`<small>${t('fav')}</small>${fav.map(row).join('')}`:'')+`<small>${t('recent')}</small>${found.filter(c=>!c.fav).map(row).join('')}`;
}
function render(){
  app.innerHTML=`<aside><div class="logo">NEXUS AI</div><button class="primary" data-a="new">＋ ${t('new')}</button><nav>${Object.entries(MODES).map(([k,v])=>`<button data-a="mode" data-id="${k}" class="${page==='chat'&&mode===k?'on':''}">${v[0]} ${(P().lang==='en'&&v[2])||v[1]}</button>`).join('')}</nav><input id="find" placeholder="${t('search')}" value="${esc(find)}"><div id="list"></div><button data-a="settings">${avatar()} ${esc(P().name)} · ${t('settings')}</button></aside><main><header><button data-a="side" title="Боковая панель (Ctrl+B)">☰</button><b>${page==='chat'?esc(cur?.title||MODES[mode][1]):t('settings')}</b><button data-a="export" title="Экспорт в Markdown">⬇</button><button data-a="txt">TXT</button><button data-a="pdf">PDF</button><button data-a="share" title="Поделиться">🔗</button><button data-a="palette" title="Ctrl+K">⌘</button>${me.admin?'<button data-a="admin">Админ</button>':''}</header><div id="feed"></div></main>`;
  list();$('#find').oninput=e=>{find=e.target.value;list()};
  if(page==='settings')return settings();
  $('main').insertAdjacentHTML('beforeend',`<div class="composer"><div id="files" style="width:100%"></div><label title="Файл или изображение"><input type="file" id="file" multiple hidden accept=".pdf,image/png,image/jpeg,image/webp,image/gif,text/*,.js,.py,.json,.md,.csv,.html,.css,.ts,.java,.cpp">📎</label><select id="style" title="Режим ответа">${[['','Обычный'],['fast','Быстрый'],['detailed','Подробный'],['teach','Обучающий'],['pro','Профессиональный'],['creative','Творческий']].map(([v,l])=>`<option value="${v}" ${(P().style||'')===v?'selected':''}>${l}</option>`).join('')}</select><button data-a="mic" title="Голосовой ввод">🎤</button><button data-a="voice" title="Озвучивание ответов">${P().speak?'🔊':'🔇'}</button><textarea id="input" rows="2" placeholder="${t('ask')}"></textarea><button class="primary" data-a="${ctrl?'stop':'send'}">${ctrl?t('stop'):t('send')}</button></div>`);
  $('#input').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send()}};
  $('#input').oninput=e=>{const c=CMDS[e.target.value.trim()];if(c&&e.target.value.endsWith(' '))e.target.value=c};
  $('#file').onchange=attach;$('#style').onchange=e=>{P().style=e.target.value;safe(api('profile',P()))};chips();feed();
}
function chips(){$('#files').innerHTML=files.map((f,i)=>`<button data-a="unfile" data-id="${i}">${esc(f.name)} ✕</button>`).join('')}
const read=(f,how)=>new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r['readAs'+how](f)});
async function attach(e){
  for(const f of e.target.files){
    const img=f.type.startsWith('image/')||f.type==='application/pdf';
    if(/\.(docx?|xlsx?)$/i.test(f.name)){toast('DOCX и XLSX пока не поддерживаются: сохраните как PDF или CSV');continue}
    if(f.size>(f.type==='application/pdf'?5e6:img?3e6:2e5)){toast(f.name+': слишком большой файл');continue}
    files.push(img?{name:f.name,type:f.type,data:(await read(f,'DataURL')).split(',')[1]}:{name:f.name,text:await read(f,'Text')});
  }
  chips();
}
function feed(){
  const f=$('#feed');if(!f||page!=='chat')return;
  f.innerHTML=cur?.messages.length?cur.messages.map((m,i)=>`<div id="m${i}" class="msg ${m.role} ${m.pin?'pinned':''}"><div class="text">${m.src?`<img src="${esc(m.src)}" alt="Результат">`:m.role==='user'?esc(m.shown??m.content):m.content?md(m.content):'<span class="dots">● ● ●</span>'}${m.images?.filter(x=>x.type.startsWith('image/')).map(x=>`<br><img width="180" src="data:${x.type};base64,${x.data}" alt="">`).join('')||''}</div><div class="tools"><small>${m.at?new Date(m.at).toLocaleString('ru',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):''}</small><button data-a="pin" data-id="${i}">${m.pin?'Открепить':'Закрепить'}</button><button data-a="drop" data-id="${i}">Удалить</button>${m.src?`<a href="${esc(m.src)}" download="nexus.png">Скачать</a>`:`<button data-a="copy" data-id="${i}">Копировать</button>`}${m.role==='user'?`<button data-a="edit" data-id="${i}">Изменить</button>`:`<button data-a="say" data-id="${i}">Озвучить</button><button data-a="regen" data-id="${i}">Повторить</button>`}</div></div>`).join(''):`<div class="empty"><h1>${t('empty')}</h1>${MODES[mode][0]} ${MODES[mode][1]}</div>`;
  const pins=(cur?.messages||[]).map((m,i)=>m.pin?`<button data-a="jump" data-id="${i}">📌 ${esc((m.shown??m.content).slice(0,30))}</button>`:'').join('');
  f.scrollTop=f.scrollHeight;if(pins)f.insertAdjacentHTML('afterbegin',`<div class="pins">${pins}</div>`);
}
function send(){
  const text=$('#input').value.trim();if(ctrl||(!text&&!files.length))return;
  if(!navigator.onLine)return toast('Нет интернета: сообщение осталось в поле ввода');
  if(!cur){cur={id:crypto.randomUUID(),title:(text||files[0].name).slice(0,40),mode,messages:[]};chats.unshift(cur)}
  const docs=files.filter(f=>f.text!=null).map(f=>`\n\nФайл ${f.name}:\n${f.text}`).join('');
  cur.messages.push({role:'user',at:Date.now(),content:text+docs,shown:text+files.map(f=>' 📎'+f.name).join(''),images:files.filter(f=>f.data)});
  files=[];$('#input').value='';render();generate();
}
async function generate(){
  const c=cur,msg={role:'assistant',content:'',at:Date.now()};
  const history=c.messages.filter(m=>!m.src);c.messages.push(msg);ctrl=new AbortController();render();
  try{
    if(c.mode==='image'){const r=await api('image',{prompt:history.at(-1).content},'POST',ctrl.signal);msg.src=r.src;msg.content='[изображение]'}
    else{
      const r=await api('chat',{mode:c.mode,style:P().style,messages:history},'POST',ctrl.signal),rd=r.body.getReader(),dec=new TextDecoder();
      for(;;){const {done,value}=await rd.read();if(done)break;msg.content+=dec.decode(value,{stream:true});if(cur===c)feed()}
      if(P().speak)say(msg.content);
      if(P().notify&&document.hidden&&window.Notification?.permission==='granted')new Notification('NEXUS AI',{body:'Ответ готов'});
    }
  }catch(e){if(e.name!=='AbortError')toast(e.message);if(!msg.content)c.messages.splice(c.messages.indexOf(msg),1)}
  ctrl=null;if(chats.includes(c))await save(c);
  const draft=$('#input')?.value;if(page==='chat'){render();$('#input').value=draft||''}
}
function say(text){
  speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text.replace(/```[\s\S]*?```/g,'').replace(/[*#`]/g,''));
  u.voice=speechSynthesis.getVoices().find(v=>v.name===P().voice)||null;u.lang=u.voice?.lang||(P().lang==='en'?'en-US':'ru-RU');u.rate=+P().rate||1;speechSynthesis.speak(u);
}
function mic(){
  const R=window.SpeechRecognition||window.webkitSpeechRecognition;if(!R)return toast('Браузер не поддерживает распознавание речи');
  if(rec)return rec.stop();
  rec=new R();rec.lang=P().lang==='en'?'en-US':'ru-RU';rec.onresult=e=>$('#input').value+=e.results[0][0].transcript;
  rec.onerror=()=>toast('Не удалось получить доступ к микрофону или распознать речь');rec.onend=()=>rec=null;rec.start();toast('Говорите… (🎤 — остановить)');
}
function settings(){
  const p=P(),opt=(n,o)=>`<select name="${n}">${o.map(([v,l])=>`<option value="${esc(v)}" ${String(p[n]||'')===v?'selected':''}>${esc(l)}</option>`).join('')}</select>`;
  $('#feed').innerHTML=`<form class="box" id="prof"><h2>Профиль</h2><small>${esc(me.email)}</small><label>Имя <input name="name" value="${esc(p.name)}" required></label><label>Аватар <input type="file" id="ava" accept="image/*"></label>
  <h2>Внешний вид</h2><label>Тема ${opt('theme',[['dark','Тёмная'],['light','Светлая'],['ocean','Океан']])}</label><label>Язык меню ${opt('lang',[['ru','Русский'],['en','English']])}</label><label>Размер текста ${opt('size',[['16','Обычный'],['14','Мелкий'],['19','Крупный']])}</label><label>Акцент ${opt('accent',[['','Фиолетовый'],['#1f9d8a','Бирюзовый'],['#d9488b','Розовый']])}</label>
  <h2>Персонализация</h2><label>Инструкции для ИИ: язык, стиль, подробность, формат<textarea name="instructions" rows="4" maxlength="2000" style="width:100%">${esc(p.instructions||'')}</textarea></label><h2>Голос и уведомления</h2><label>Голос ${opt('voice',[['','По умолчанию'],...speechSynthesis.getVoices().map(v=>[v.name,v.name])])}</label><label>Скорость ${opt('rate',[['1','1×'],['0.8','0.8×'],['1.3','1.3×']])}</label><label><input type="checkbox" name="notify" ${p.notify?'checked':''}> Уведомлять, когда ответ готов</label><button class="primary">Сохранить</button></form>
  <form class="box" id="pass"><h2>Пароль</h2><input name="old" type="password" placeholder="Старый пароль" required><input name="next" type="password" placeholder="Новый пароль" minlength="8" required><button>Сменить пароль</button><button type="button" data-a="logout">${t('out')}</button><small>Горячие клавиши: Ctrl+B — панель, Alt+N — новый чат, Esc — стоп. Команды: ${Object.keys(CMDS).join(' ')} и пробел.</small></form>`;
  let ava=p.avatar;
  $('#ava').onchange=async e=>{const i=await createImageBitmap(e.target.files[0]),c=document.createElement('canvas');c.width=c.height=96;const s=Math.min(i.width,i.height);c.getContext('2d').drawImage(i,(i.width-s)/2,(i.height-s)/2,s,s,0,0,96,96);ava=c.toDataURL('image/jpeg',.85)};
  $('#prof').onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));d.notify=!!d.notify;d.avatar=ava;d.speak=p.speak;d.style=p.style;if(d.notify)await window.Notification?.requestPermission();try{await api('profile',d);me.profile=d;document.documentElement.style.removeProperty('--acc');look();render();toast('Сохранено')}catch(x){toast(x.message)}};
  $('#pass').onsubmit=async e=>{e.preventDefault();try{await api('password',Object.fromEntries(new FormData(e.target)));e.target.reset();toast('Пароль изменён')}catch(x){toast(x.message)}};
}
function fresh(m=mode){cur=null;mode=m;page='chat';render()}
document.onclick=async e=>{
  const b=e.target.closest('[data-a]');if(!b)return;const {a,id}=b.dataset,c=chats.find(x=>x.id===id),m=cur?.messages[id];
  const side=()=>app.classList.toggle('closed'),mobile=()=>{if(innerWidth<761)app.classList.add('closed')};
  const acts={
    side,new:()=>{fresh();mobile()},mode:()=>{fresh(id);mobile()},open:()=>{cur=c;mode=c.mode;page='chat';render();mobile()},
    settings:()=>{page='settings';render();mobile()},
    star:()=>{c.fav=!c.fav;save(c);list()},
    rename:()=>{const n=prompt('Название чата',c.title)?.trim();if(n){c.title=n;save(c);list()}},
    del:async()=>{if(ctrl)return toast('Сначала остановите генерацию');if(!confirm('Удалить чат?'))return;await safe(api('chats/'+id,null,'DELETE'));chats=chats.filter(x=>x!==c);if(cur===c)cur=null;render()},
    send,stop:()=>ctrl?.abort(),mic,
    voice:()=>{P().speak=!P().speak;speechSynthesis.cancel();b.textContent=P().speak?'🔊':'🔇';safe(api('profile',P()))},
    unfile:()=>{files.splice(id,1);chips()},
    copy:()=>navigator.clipboard.writeText(m.shown??m.content).then(()=>toast('Скопировано')),
    code:()=>navigator.clipboard.writeText(b.nextSibling.textContent).then(()=>toast('Скопировано')),
    say:()=>say(m.content),
    edit:()=>{if(ctrl)return;const n=prompt('Изменить сообщение',m.shown??m.content);if(n==null||!n.trim())return;m.content=m.shown=n;cur.messages.length=+id+1;generate()},
    regen:()=>{if(ctrl)return;cur.messages.length=+id;generate()},
    export:()=>{if(!cur)return toast('Откройте чат');const u=URL.createObjectURL(new Blob([`# ${cur.title}\n\n`+cur.messages.map(x=>`**${x.role==='user'?'Вы':'NEXUS'}:** ${x.content}`).join('\n\n')],{type:'text/markdown'}));Object.assign(document.createElement('a'),{href:u,download:'chat.md'}).click();URL.revokeObjectURL(u)},
    logout:async()=>{ctrl?.abort();await safe(api('logout',{}));location.reload()}
  };
  Object.assign(acts,extra(id));
  acts[a]?.();
};
document.onkeydown=e=>{if(!me)return;if(e.ctrlKey&&e.code==='KeyB'){e.preventDefault();app.classList.toggle('closed')}if(e.altKey&&e.code==='KeyN'){e.preventDefault();fresh()}if(e.key==='Escape')ctrl?.abort()};
if(innerWidth<761)app.classList.add('closed');

