const WebSocket = require('ws');
const crypto = require('crypto');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 8080;
const CERT_PATH = path.join(__dirname, 'certs', 'cert.pem');
const KEY_PATH = path.join(__dirname, 'certs', 'key.pem');

if (!fs.existsSync(CERT_PATH) || !fs.existsSync(KEY_PATH)) {
  console.error('Certificado não encontrado em server/certs/.');
  console.error('Rode "npm run generate-cert" antes de iniciar o servidor.');
  process.exit(1);
}

const httpsServer = https.createServer({
  cert: fs.readFileSync(CERT_PATH),
  key: fs.readFileSync(KEY_PATH),
});

const wss = new WebSocket.Server({ server: httpsServer });

// sessionId -> { host: ws, password: string, client: ws|null }
const sessions = new Map();

function genId() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function genPassword() {
  return crypto.randomBytes(4).toString('hex');
}

function send(ws, obj) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(obj));
  }
}

wss.on('connection', (ws) => {
  ws.role = null;
  ws.sessionId = null;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch (e) {
      return;
    }

    switch (msg.type) {
      case 'host_register': {
        const id = genId();
        const password = genPassword();
        sessions.set(id, { host: ws, password, client: null });
        ws.role = 'host';
        ws.sessionId = id;
        send(ws, { type: 'registered', id, password });
        console.log(`Host registrado: ${id}`);
        break;
      }

      case 'client_connect': {
        const session = sessions.get(msg.id);
        if (!session) {
          send(ws, { type: 'error', message: 'ID não encontrado' });
          return;
        }
        if (session.password !== msg.password) {
          send(ws, { type: 'error', message: 'Senha incorreta' });
          return;
        }
        if (session.client) {
          send(ws, { type: 'error', message: 'Sessão já possui um cliente conectado' });
          return;
        }

        ws.role = 'client';
        ws.sessionId = msg.id;
        session.client = ws;

        // Pede confirmação manual no host antes de liberar a conexão
        send(session.host, { type: 'incoming_request' });
        send(ws, { type: 'waiting_approval' });
        break;
      }

      case 'host_approve': {
        const session = sessions.get(ws.sessionId);
        if (session && session.client) {
          send(session.client, { type: 'connected' });
          send(session.host, { type: 'client_connected' });
        }
        break;
      }

      case 'host_reject': {
        const session = sessions.get(ws.sessionId);
        if (session && session.client) {
          send(session.client, { type: 'rejected' });
          session.client.close();
          session.client = null;
        }
        break;
      }

      // Repassa mensagens de sinalização WebRTC (oferta/resposta SDP) entre
      // host e cliente. Depois que a conexão P2P for estabelecida, vídeo e
      // input passam a trafegar direto entre os dois, sem passar mais aqui.
      case 'signal': {
        const session = sessions.get(ws.sessionId);
        if (!session) return;
        const target = ws.role === 'host' ? session.client : session.host;
        send(target, msg);
        break;
      }
    }
  });

  ws.on('close', () => {
    if (!ws.sessionId) return;
    const session = sessions.get(ws.sessionId);
    if (!session) return;

    if (ws.role === 'host') {
      send(session.client, { type: 'host_disconnected' });
      sessions.delete(ws.sessionId);
      console.log(`Host removido: ${ws.sessionId}`);
    } else if (ws.role === 'client') {
      send(session.host, { type: 'client_disconnected' });
      session.client = null;
    }
  });
});

httpsServer.listen(PORT, () => {
  console.log(`Relay server (WSS/TLS) rodando na porta ${PORT}`);
});
