const { app, BrowserWindow, ipcMain, shell } = require('electron');
const Database = require('better-sqlite3');
const path = require('path');

let db;
function initDb() {
  const file = path.join(app.getPath('userData'), 'rusthelper.sqlite');
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS players (
      id INTEGER PRIMARY KEY AUTOINCREMENT, steam_id TEXT NOT NULL UNIQUE,
      nickname TEXT NOT NULL, notes TEXT DEFAULT '', is_team INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS servers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
      address TEXT DEFAULT '', map_url TEXT DEFAULT '', notes TEXT DEFAULT '',
      favorite INTEGER DEFAULT 0, created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS raids (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL,
      server_id INTEGER, target TEXT DEFAULT '', result TEXT DEFAULT 'planned',
      explosives TEXT DEFAULT '', estimated_cost REAL DEFAULT 0,
      notes TEXT DEFAULT '', happened_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE IF NOT EXISTS markers (
      id INTEGER PRIMARY KEY AUTOINCREMENT, server_id INTEGER,
      label TEXT NOT NULL, marker_type TEXT DEFAULT 'custom',
      x REAL, y REAL, notes TEXT DEFAULT ''
    );
  `);
}
function all(table) {
  const allowed = {players:'players', servers:'servers', raids:'raids', markers:'markers'};
  if (!allowed[table]) throw new Error('Unknown table');
  return db.prepare(`SELECT * FROM ${allowed[table]} ORDER BY id DESC`).all();
}
function createWindow() {
  const win = new BrowserWindow({
    width: 1280, height: 820, minWidth: 960, minHeight: 640,
    backgroundColor: '#111820',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.loadFile('index.html');
}
app.whenReady().then(() => { initDb(); createWindow(); app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(); }); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('before-quit', () => { if (db) db.close(); });

ipcMain.handle('list', (_e, table) => all(table));
ipcMain.handle('add-player', (_e, p) => {
  const id = String(p.steam_id || '').trim();
  if (!/^\d{17}$/.test(id)) throw new Error('SteamID должен содержать 17 цифр.');
  db.prepare('INSERT INTO players (steam_id,nickname,notes,is_team) VALUES (?,?,?,?)')
    .run(id, String(p.nickname||'Без имени').trim(), String(p.notes||''), p.is_team ? 1 : 0);
  return all('players');
});
ipcMain.handle('delete', (_e, {table,id}) => {
  const allowed = {players:'players',servers:'servers',raids:'raids',markers:'markers'};
  if (!allowed[table]) throw new Error('Unknown table');
  db.prepare(`DELETE FROM ${allowed[table]} WHERE id=?`).run(Number(id));
  return all(table);
});
ipcMain.handle('toggle-team', (_e, id) => {
  db.prepare('UPDATE players SET is_team=1-is_team WHERE id=?').run(Number(id));
  return all('players');
});
ipcMain.handle('add-server', (_e, s) => {
  db.prepare('INSERT INTO servers (name,address,map_url,notes,favorite) VALUES (?,?,?,?,?)')
    .run(String(s.name||'').trim(),String(s.address||''),String(s.map_url||''),String(s.notes||''),s.favorite?1:0);
  return all('servers');
});
ipcMain.handle('add-raid', (_e, r) => {
  db.prepare('INSERT INTO raids (title,target,result,explosives,estimated_cost,notes) VALUES (?,?,?,?,?,?)')
    .run(String(r.title||'Рейд'),String(r.target||''),String(r.result||'planned'),String(r.explosives||''),Number(r.estimated_cost||0),String(r.notes||''));
  return all('raids');
});
ipcMain.handle('add-marker', (_e, m) => {
  db.prepare('INSERT INTO markers (label,marker_type,x,y,notes) VALUES (?,?,?,?,?)')
    .run(String(m.label||'Метка'),String(m.marker_type||'custom'),Number(m.x||0),Number(m.y||0),String(m.notes||''));
  return all('markers');
});
ipcMain.handle('open-external', async (_e, url) => {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) throw new Error('Разрешены только HTTPS-ссылки.');
  await shell.openExternal(url);
});
