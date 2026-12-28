// Закрепление, удаление, экспорт, ссылки, палитра Ctrl+K, админка
function extra(id){
  const m=cur?.messages[id];
  const need=()=>cur||toast('Сначала откройте чат');
  return{
    pin:()=>{m.pin=!m.pin;save(cur);feed()},
    jump:()=>$('#m'+id).scrollIntoView({behavior:'smooth'}),
    drop:()=>{if(ctrl)return toast('Сначала остановите генерацию');if(!confirm('Удалить сообщение?'))return;cur.messages.splice(+id,1);save(cur);feed()},
    txt:()=>{if(!need())return;const u=URL.createObjectURL(new Blob([cur.title+'\n\n'+cur.messages.map(x=>(x.role==='user'?'Вы: ':'NEXUS: ')+(x.shown??x.content)).join('\n\n')],{type:'text/plain'}));Object.assign(document.createElement('a'),{href:u,download:'chat.txt'}).click();URL.revokeObjectURL(u)},
    pdf:()=>need()&&print(),
    share:async()=>{
      if(!need())return;
      if(!confirm('Создать ссылку? Переписку увидит любой, у кого она есть.\n«Отмена» отзовёт прежнюю ссылку.'))return safe(api('share',{id:cur.id,revoke:true}).then(()=>toast('Доступ по ссылке закрыт')));
      try{await api('chats',cur);const {token}=await api('share',{id:cur.id});prompt('Скопируйте ссылку',location.origin+'/#share/'+token)}catch(e){toast(e.message)}
    },
    palette,admin
  };
}
function palette(){
  if($('dialog'))return $('dialog').remove();
  const items=[['Новый чат',()=>fresh()],['Настройки и персонализация',()=>{page='settings';render()}],...Object.entries(MODES).map(([k,v])=>[v[1],()=>fresh(k)]),...chats.map(c=>['Чат: '+c.title,()=>{cur=c;mode=c.mode;page='chat';render()}])];
  if(me.admin)items.push(['Админ-панель',admin]);
  const d=document.body.appendChild(document.createElement('dialog'));
  d.innerHTML='<input placeholder="Команда или чат…"><div></div>';
  const input=d.firstChild,box=d.lastChild;
  const draw=()=>{box.replaceChildren(...items.filter(x=>x[0].toLowerCase().includes(input.value.toLowerCase())).slice(0,9).map(([name,run])=>Object.assign(document.createElement('button'),{textContent:name,onclick:()=>{d.remove();run()}})))};
  input.oninput=draw;input.onkeydown=e=>{if(e.key==='Enter')box.firstChild?.click()};d.onclose=()=>d.remove();draw();d.showModal();
}
async function admin(){
  try{
    const a=await api('admin');page='admin';render0();
    $('#feed').innerHTML=`<div class="box"><h2>Админ-панель</h2><p>Сервер работает ${a.uptime} с, память ${a.memory} МБ. Пользователей: ${a.users.length}.</p>${a.users.map(u=>`<form data-u="${u.id}"><b>${esc(u.email)}</b><br><small>запросов сегодня ${u.today||0}, всего ${u.total||0}</small><br><input name="lim" type="number" min="0" placeholder="лимит в день" value="${u.lim??''}"> <label><input type="checkbox" name="blocked" ${u.blocked?'checked':''}> блок</label> <button>Сохранить</button></form>`).join('')}<h2>Ошибки</h2>${a.errors.map(e=>`<small>${new Date(e.at).toLocaleString('ru')}: ${esc(e.msg)}</small>`).join('')||'Ошибок нет'}</div>`;
    document.querySelectorAll('[data-u]').forEach(f=>f.onsubmit=async e=>{e.preventDefault();await safe(api('admin',{id:f.dataset.u,lim:f.lim.value,blocked:f.blocked.checked}).then(()=>toast('Сохранено')))});
  }catch(e){toast(e.message)}
}
// каркас страницы без поля ввода
function render0(){const p=page;page='settings';const s=settings;settings=()=>{};render();settings=s;page=p;$('header b').textContent='Админ-панель'}
async function shared(){
  try{const c=await api('share/'+location.hash.slice(7));app.innerHTML=`<main><div id="feed"><div class="box"><h2>${esc(c.title)}</h2></div>${c.messages.map(m=>`<div class="msg ${m.role}"><div class="text">${m.role==='user'?esc(m.content):md(m.content)}</div></div>`).join('')}</div></main>`;
    app.onclick=e=>{if(e.target.dataset.a==='code'){e.stopPropagation();navigator.clipboard.writeText(e.target.nextSibling.textContent)}}
  }catch(e){app.textContent=e.message}
}
addEventListener('keydown',e=>{if(me&&(e.ctrlKey||e.metaKey)&&e.code==='KeyK'){e.preventDefault();palette()}});
addEventListener('offline',()=>toast('Нет соединения с интернетом'));
addEventListener('online',()=>toast('Соединение восстановлено'));
boot();
