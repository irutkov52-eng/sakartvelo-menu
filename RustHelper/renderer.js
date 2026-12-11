const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const toast=t=>{const el=$('#toast');el.textContent=t;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2500)};
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let cache={players:[],servers:[],raids:[],markers:[]};
async function refresh(){
 for(const t of Object.keys(cache)) cache[t]=await window.rusthelper.list(t);
 $('#stat-players').textContent=cache.players.length;
 $('#stat-team').textContent=cache.players.filter(p=>p.is_team).length;
 $('#stat-servers').textContent=cache.servers.length;
 $('#stat-raids').textContent=cache.raids.length;
 renderPlayers();renderServers();renderRaids();renderMarkers();
}
function record(title,sub,buttons){return `<div class="record"><div><b>${esc(title)}</b><small>${esc(sub)}</small></div><div class="actions">${buttons}</div></div>`;}
function del(table,id){return `<button class="danger" data-del="${table}" data-id="${id}">Удалить</button>`;}
function renderPlayers(){
 const q=$('#player-search').value.toLowerCase();
 $('#players-list').innerHTML=cache.players.filter(p=>(p.nickname+' '+p.steam_id).toLowerCase().includes(q)).map(p=>record(p.nickname,p.steam_id+' · '+(p.notes||'без заметок')+(p.is_team?' · МОЯ КОМАНДА':''),`<button data-team="${p.id}">${p.is_team?'Убрать из команды':'В команду'}</button><button data-steam="${p.steam_id}">Steam</button>${del('players',p.id)}`)).join('')||'<p class="muted">Игроков пока нет.</p>';
}
function renderServers(){
 $('#servers-list').innerHTML=cache.servers.map(s=>record(s.name,s.address||s.notes||'Адрес не указан',`${s.map_url?`<button data-url="${esc(s.map_url)}">Открыть карту</button>`:''}${del('servers',s.id)}`)).join('')||'<p class="muted">Серверов пока нет.</p>';
 $('#map-links').innerHTML=cache.servers.filter(s=>s.map_url).map(s=>record(s.name,s.map_url,`<button data-url="${esc(s.map_url)}">Открыть</button>`)).join('')||'<p class="muted">Добавь ссылку на карту в настройках сервера.</p>';
}
function renderRaids(){ $('#raids-list').innerHTML=cache.raids.map(r=>record(r.title,r.target+' · '+r.result+' · оценка: '+r.estimated_cost+' серы',del('raids',r.id))).join('')||'<p class="muted">Записей пока нет.</p>'; }
function renderMarkers(){ $('#markers-list').innerHTML=cache.markers.map(m=>record(m.label,m.marker_type+' · X: '+m.x+' / Y: '+m.y+' · '+m.notes,del('markers',m.id))).join('')||'<p class="muted">Метки пока не добавлены.</p>'; }
$$('.nav').forEach(b=>b.addEventListener('click',()=>{$$('.nav').forEach(x=>x.classList.toggle('active',x===b));$$('.page').forEach(x=>x.classList.toggle('active',x.id===b.dataset.tab));$('#page-title').textContent=b.textContent;}));
$('#player-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);try{await window.rusthelper.addPlayer({nickname:f.get('nickname'),steam_id:f.get('steam_id'),notes:f.get('notes'),is_team:f.has('is_team')});e.target.reset();await refresh();toast('Игрок добавлен');}catch(x){toast(x.message);}});
$('#server-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);await window.rusthelper.addServer(Object.fromEntries(f));e.target.reset();await refresh();toast('Сервер сохранён');});
$('#raid-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);await window.rusthelper.addRaid(Object.fromEntries(f));e.target.reset();await refresh();toast('Рейд сохранён');});
$('#marker-form').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);await window.rusthelper.addMarker(Object.fromEntries(f));e.target.reset();await refresh();toast('Метка добавлена');});
$('#player-search').addEventListener('input',renderPlayers);
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b)return;
 if(b.dataset.del){await window.rusthelper.remove(b.dataset.del,Number(b.dataset.id));await refresh();toast('Запись удалена');}
 if(b.dataset.team){await window.rusthelper.toggleTeam(Number(b.dataset.team));await refresh();}
 if(b.dataset.steam) await window.rusthelper.openExternal('https://steamcommunity.com/profiles/'+b.dataset.steam);
 if(b.dataset.url) await window.rusthelper.openExternal(b.dataset.url);
});
const costs={
 stone:{rocket:4,c4:2,satchel:10,explosive:185},metal:{rocket:8,c4:4,satchel:23,explosive:400},
 armored:{rocket:15,c4:8,satchel:null,explosive:800},wood:{rocket:1,c4:1,satchel:2,explosive:49},
 garage:{rocket:3,c4:2,satchel:9,explosive:150},sheet:{rocket:2,c4:1,satchel:4,explosive:63}
};
$('#calculate').addEventListener('click',()=>{const t=$('#raid-target').value,i=$('#raid-item').value,n=costs[t][i];$('#calc-result').textContent=n===null?'Нет надёжной типовой оценки для этой комбинации.':n+' шт. (ориентир; зависит от актуальных игровых настроек и типа объекта).';});
$('#repo-link').addEventListener('click',e=>{e.preventDefault();window.rusthelper.openExternal(e.currentTarget.href);});
refresh().catch(e=>toast(e.message));
