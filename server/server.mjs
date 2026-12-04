// An HTTP/2 + TLS server on :8444, behind a TCP proxy on :8443 that silently
// drops a connection once it has carried no bytes for IDLE_MS: it keeps
// accepting writes but never forwards them, and never closes the socket. New
// connections work. This is what an idle-timeout middlebox that does not send
// a FIN/RST looks like to the client.
// Usage: node server/server.mjs [idleMs]
import fs from 'node:fs';
import http2 from 'node:http2';
import net from 'node:net';

const IDLE_MS = Number(process.argv[2]) || 30_000;
const certs = new URL('./certs/', import.meta.url);

function log(message) {
  console.log(`${new Date().toISOString().slice(11, 23)} ${message}`);
}

const h2 = http2.createSecureServer({
  key: fs.readFileSync(new URL('server.key', certs)),
  cert: fs.readFileSync(new URL('server.pem', certs)),
});
let sessions = 0;
h2.on('session', (session) => {
  const id = ++sessions;
  session.on('close', () => log(`h2 session#${id} closed`));
  session.id = id;
});
h2.on('request', (req, res) => {
  log(`h2 session#${req.stream.session.id} ${req.method} ${req.url} received`);
  req.resume();
  req.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  });
});
h2.listen(8444, '127.0.0.1');

let connections = 0;
function handleConnection(client) {
  const id = ++connections;
  let lastByteAt = Date.now();
  let isDead = false;
  const upstream = net.connect(8444, '127.0.0.1');
  log(`conn#${id} open`);
  const timer = setInterval(() => {
    if (!isDead && Date.now() - lastByteAt >= IDLE_MS) {
      isDead = true;
      log(`conn#${id} idle ${IDLE_MS}ms: now silently dropping bytes`);
    }
  }, 250);
  upstream.on('data', (chunk) => {
    if (isDead) return;
    lastByteAt = Date.now();
    client.write(chunk);
  });
  client.on('data', (chunk) => {
    if (isDead) {
      log(`conn#${id} dropped ${chunk.length} bytes from the app`);
      return;
    }
    lastByteAt = Date.now();
    upstream.write(chunk);
  });
  for (const socket of [client, upstream]) socket.on('error', () => {});
  client.on('close', () => {
    clearInterval(timer);
    upstream.destroy();
    log(`conn#${id} closed by the app`);
  });
}
// Loopback only: some VPN clients hold :8443 on their own interfaces.
for (const host of ['127.0.0.1', '::1']) net.createServer(handleConnection).listen(8443, host);
log(`listening on https://localhost:8443, idle drop after ${IDLE_MS}ms`);
