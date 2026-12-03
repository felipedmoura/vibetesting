// A tiny local app to try VibeTesting against, with no network access needed.
//
//   node examples/demo/server.mjs      # http://127.0.0.1:4173
import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 4173);

const page = (title, body) =>
  `<!doctype html><html lang="en"><meta charset="utf-8"><title>${title}</title>
<body style="font:16px system-ui;max-width:24em;margin:4em auto">${body}</body></html>`;

createServer((request, response) => {
  const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
  response.setHeader('content-type', 'text/html; charset=utf-8');
  if (url.pathname === '/welcome') {
    const email = url.searchParams.get('email') ?? '';
    response.end(
      page('Welcome', `<h1>Welcome aboard</h1><p>Signed up as <b>${escapeHtml(email)}</b></p>`),
    );
    return;
  }
  response.end(
    page(
      'Sign up',
      `<h1>Sign up</h1>
<form action="/welcome">
  <label>Email <input name="email" type="email" required></label>
  <button type="submit">Create account</button>
</form>`,
    ),
  );
}).listen(port, '127.0.0.1', () => console.log(`Demo app on http://127.0.0.1:${port}/`));

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
