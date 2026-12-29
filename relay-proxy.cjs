// Test-only local relay: Chromium cannot authenticate to the sandbox egress
// proxy directly, so this tiny unauthenticated proxy on 127.0.0.1 forwards
// Chromium's requests through the egress proxy (read from the environment at
// runtime), adding the Proxy-Authorization header itself. Used only by
// screenshot.cjs. Not part of the app.
const net = require('net');

const upstream = new URL(process.env.https_proxy || process.env.HTTPS_PROXY || '');
const AUTH = 'Basic ' + Buffer.from(`${decodeURIComponent(upstream.username)}:${decodeURIComponent(upstream.password)}`).toString('base64');
const UP_HOST = upstream.hostname;
const UP_PORT = Number(upstream.port) || 3128;

const server = net.createServer((client) => {
  let buf = Buffer.alloc(0);
  let up = null; // upstream socket, once the request head is handled

  client.on('data', (chunk) => {
    if (up) { up.write(chunk); return; } // body / tunnel bytes after the head
    buf = Buffer.concat([buf, chunk]);
    const idx = buf.indexOf('\r\n\r\n');
    if (idx === -1) return;
    const headBuf = buf.slice(0, idx + 4);
    const rest = buf.slice(idx + 4);
    const firstLine = headBuf.toString('latin1').split('\r\n')[0];

    if (/^CONNECT\s/i.test(firstLine)) {
      // HTTPS tunnel: CONNECT upstream, wait for 200, then pipe raw bytes.
      const target = firstLine.split(' ')[1];
      const sock = net.connect(UP_PORT, UP_HOST, () => {
        sock.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nProxy-Authorization: ${AUTH}\r\nProxy-Connection: keep-alive\r\n\r\n`);
      });
      let upBuf = Buffer.alloc(0);
      let established = false;
      sock.on('data', (c) => {
        if (established) return;
        upBuf = Buffer.concat([upBuf, c]);
        const i = upBuf.indexOf('\r\n\r\n');
        if (i === -1) return;
        if (!/^HTTP\/1\.1 200/.test(upBuf.slice(0, i).toString())) {
          client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n');
          sock.destroy();
          return;
        }
        established = true;
        up = sock;
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        const leftover = upBuf.slice(i + 4);
        if (leftover.length) client.write(leftover);
        sock.pipe(client);
        if (rest.length) sock.write(rest);
      });
      sock.on('error', () => { try { client.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); } catch {} });
      client.on('error', () => sock.destroy());
    } else {
      // Plain HTTP: forward the request (absolute URI) through the proxy.
      let head = headBuf.toString('latin1');
      head = head.replace(/^Proxy-Authorization:.*\r\n/gim, '');
      head = head.replace(/\r\n\r\n$/, `\r\nProxy-Authorization: ${AUTH}\r\n\r\n`);
      const sock = net.connect(UP_PORT, UP_HOST, () => {
        sock.write(head);
        if (rest.length) sock.write(rest);
      });
      up = sock;
      sock.pipe(client);
      sock.on('error', () => { try { client.end(); } catch {} });
      client.on('error', () => sock.destroy());
    }
  });
  client.on('error', () => {});
});

server.on('error', (e) => console.error('relay server error:', e.message));
const PORT = Number(process.argv[2] || 18080);
server.listen(PORT, '127.0.0.1', () => console.log(`relay listening on 127.0.0.1:${PORT}`));
