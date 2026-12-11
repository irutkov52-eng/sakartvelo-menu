const express = require('express');
const http = require('http');
const https = require('https');
const WebSocket = require('ws');
const RustPlus = require('@liamcottle/rustplus.js');
const { spawn } = require('child_process');
const fs = require('fs');

const app = express();
const server = http.createServer(app);
const wss = new WebSocket.Server({ server });

app.use(express.static('public'));
app.use(express.json());

let rustplus = null;
const SERVERS_FILE = 'saved_servers.json';

function getSavedServers() {
    if (!fs.existsSync(SERVERS_FILE)) return [];
    try { return JSON.parse(fs.readFileSync(SERVERS_FILE, 'utf8')); } catch (e) { return []; }
}

function saveServer(srv) {
    let list = getSavedServers();
    list = list.filter(s => !(s.name === srv.name && s.playerId === srv.playerId));
    list.unshift(srv);
    fs.writeFileSync(SERVERS_FILE, JSON.stringify(list, null, 2));
    return list;
}

function broadcast(data) {
    wss.clients.forEach(client => {
        if (client.readyState === WebSocket.OPEN) {
            client.send(JSON.stringify(data));
        }
    });
}

// Поиск IP и App Port по названию сервера через базу BattleMetrics
function findServerByName(serverName) {
    return new Promise((resolve) => {
        if (!serverName) return resolve(null);
        const shortName = serverName.split('|')[0].trim();
        const host = ['api', 'battlemetrics', 'com'].join('.');
        const u = new URL('/servers', 'https://' + host);
        u.searchParams.set('filter[game]', 'rust');
        u.searchParams.set('filter[search]', shortName);

        https.get(u.toString(), { headers: { 'User-Agent': 'RustHelper/1.0' } }, (res) => {
            let body = '';
            res.on('data', chunk => body += chunk);
            res.on('end', () => {
                try {
                    const json = JSON.parse(body);
                    if (json.data && json.data.length > 0) {
                        const match = json.data.find(d => d.attributes.ip && d.attributes.name.toLowerCase().includes(serverName.split('|').slice(0, 2).join('|').trim().toLowerCase()))
                                   || json.data.find(d => d.attributes.ip);
                        if (match && match.attributes.ip) {
                            const ip = match.attributes.ip;
                            const gamePort = match.attributes.port;
                            const appPort = gamePort === 28015 ? 28082 : (gamePort + 67);
                            return resolve({ ip, port: String(appPort), gamePort: String(gamePort) });
                        }
                    }
                    resolve(null);
                } catch (e) { resolve(null); }
            });
        }).on('error', () => resolve(null));
    });
}

function startFcmListener() {
    if (!fs.existsSync('rustplus.config.json')) {
        broadcast({ type: 'log', text: '⚠️ Файл rustplus.config.json не найден! Нужна привязка Steam.' });
        return;
    }

    const listener = spawn('npx', ['@liamcottle/rustplus.js', 'fcm-listen'], { shell: true });
    let buffer = '';

    listener.stdout.on('data', async (chunk) => {
        const text = chunk.toString().replace(/\x1b\[[0-9;]*m/g, '');
        buffer += text;

        if (buffer.includes('playerToken') && buffer.includes('playerId')) {
            const clean = buffer.replace(/\\\"/g, '"');
            const tokenMatch = clean.match(/"playerToken"\\s*:\\s*" ?(-?\\d+)"?/);
            const idMatch = clean.match(/"playerId"\\s*:\\s*"?(\\d+)"?/);
            const nameMatch = clean.match(/"name"\\s*:\\s*"([^"]+)"/);
            const ipMatch = clean.match(/"ip"\\s*:\\s*"([^"]+)"/);
            const portMatch = clean.match(/"port"\\s*:\\s*"?(\\d+)"?/);
            const logoMatch = clean.match(/"logo"\\s*:\\s*"([^"]+)"/);

            if (tokenMatch && idMatch) {
                buffer = '';
                let ip = ipMatch ? ipMatch[1] : '';
                let port = portMatch ? portMatch[1] : '';
                const srvName = nameMatch ? nameMatch[1] : 'Сервер Rust';

                if (!ip || !port) {
                    const detected = await findServerByName(srvName);
                    if (detected) {
                        ip = ip || detected.ip;
                        port = port || detected.port;
                        broadcast({ type: 'log', text: `🌐 Найдено в базе: ${ip}:${port} (игровой ${detected.gamePort})` });
                    }
                }

                const serverObj = {
                    name: srvName,
                    ip: ip,
                    port: port,
                    playerId: idMatch[1],
                    playerToken: tokenMatch[1],
                    logo: logoMatch ? logoMatch[1] : ''
                };

                broadcast({ type: 'log', text: '🔔 Запрос привязки от: ' + serverObj.name });
                broadcast({ type: 'confirm_pair', server: serverObj });
            }
        }
        if (buffer.length > 20000) buffer = buffer.slice(-10000);
    });
}

function connectToRustServer(srv) {
    if (!srv.ip || !srv.port) {
        broadcast({ type: 'log', text: '⚠️ Укажите IP и App Port для подключения.' });
        return;
    }
    if (rustplus) {
        try { rustplus.disconnect(); } catch (e) {}
    }

    if (srv.playerId && srv.playerToken) {
        const list = getSavedServers();
        const existing = list.find(s => s.playerId === srv.playerId && s.playerToken === srv.playerToken);
        if (existing) {
            existing.ip = srv.ip;
            existing.port = srv.port;
            fs.writeFileSync(SERVERS_FILE, JSON.stringify(list, null, 2));
            broadcast({ type: 'init', servers: list });
        }
    }

    broadcast({ type: 'log', text: `Подключаемся к ${srv.ip}:${srv.port}...` });
    rustplus = new RustPlus(srv.ip, srv.port, srv.playerId, srv.playerToken);

    rustplus.on('connected', () => {
        broadcast({ type: 'status', connected: true, text: 'Подключено: ' + (srv.name || srv.ip) });
        broadcast({ type: 'log', text: '✅ Успешное подключение к серверу!' });
        rustplus.getInfo((msg) => broadcast({ type: 'info', payload: msg.response.info }));
    });

    rustplus.on('error', (err) => {
        broadcast({ type: 'status', connected: false, text: 'Ошибка подключения' });
        broadcast({ type: 'log', text: '❌ Ошибка: ' + err.message });
    });

    rustplus.connect();
}

wss.on('connection', (ws) => {
    ws.send(JSON.stringify({ type: 'init', servers: getSavedServers() }));
});

app.post('/api/confirm-server', (req, res) => {
    const srv = req.body;
    const updatedList = saveServer(srv);
    broadcast({ type: 'init', servers: updatedList });
    if (srv.ip && srv.port) connectToRustServer(srv);
    res.json({ status: 'ok' });
});

app.post('/api/connect', (req, res) => {
    connectToRustServer(req.body);
    res.json({ status: 'connecting' });
});

app.post('/api/delete-server', (req, res) => {
    const { index } = req.body;
    const list = getSavedServers();
    if (index >= 0 && index < list.length) {
        list.splice(index, 1);
        fs.writeFileSync(SERVERS_FILE, JSON.stringify(list, null, 2));
        broadcast({ type: 'init', servers: list });
    }
    res.json({ status: 'deleted' });
});

server.listen(Number(process.env.PORT || 3000), () => {
    console.log(`RustHelper запущен: http://localhost:${process.env.PORT || 3000}/`);
    startFcmListener();
});
