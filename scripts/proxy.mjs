import http from 'node:http';

/** Bir ünvan: /api API-yə, qalanı sayta (WebSocket daxil). clientIp: istifadəçinin IP-sini sorğudan tapır. */
export function proxy({ api, web, clientIp = (request) => request.socket.remoteAddress }) {
  // Kənarda https var, başlıq elə gedir ki, sayt öz ünvanını düzgün bilsin.
  const target = (request) => ({ host: '127.0.0.1', port: request.url.startsWith('/api/') ? api : web, path: request.url, method: request.method, headers: { ...request.headers, 'x-forwarded-for': clientIp(request), 'x-forwarded-proto': 'https' } });
  return http.createServer((request, response) => {
    const call = http.request(target(request), (answer) => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
    call.on('error', () => { if (!response.headersSent) response.writeHead(502); response.end(); });
    response.on('close', () => call.destroy());
    request.pipe(call);
  }).on('upgrade', (request, socket, head) => {
    const call = http.request(target(request));
    call.on('upgrade', (answer, upstream, first) => {
      const lines = Object.entries(answer.headers).map(([key, value]) => `${key}: ${value}`);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join('\r\n')}\r\n\r\n`);
      if (first.length) socket.write(first);
      if (head.length) upstream.write(head);
      upstream.pipe(socket).pipe(upstream);
      upstream.on('error', () => socket.destroy());
      socket.on('error', () => upstream.destroy());
    });
    call.on('error', () => socket.destroy());
    call.on('response', () => socket.destroy());
    socket.on('error', () => call.destroy());
    call.end();
  });
}
