// A tiny local app to try VibeTesting against, with no network access needed.
//
//   node examples/demo/server.mjs               # http://127.0.0.1:4173 (English)
//   DEMO_LANG=pt node examples/demo/server.mjs  # en, pt, es or fr
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { demoStrings } from './strings.mjs';

const css = `
  :root{color-scheme:light}
  *{box-sizing:border-box}
  body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f4f1ea;color:#0b0d10}
  header{padding:18px 32px;background:#0b0d10;color:#e8f84f;font-weight:800;letter-spacing:-.02em}
  main{max-width:26rem;margin:56px auto;padding:32px;background:#fff;border:1px solid #0b0d10;border-radius:14px;box-shadow:8px 8px 0 #0b0d10}
  h1{margin:0 0 20px;font-size:1.9rem;letter-spacing:-.03em}
  label{display:block;font-weight:600}
  input{display:block;width:100%;margin:8px 0 20px;padding:12px;border:1px solid #0b0d10;border-radius:8px;font:inherit}
  button{padding:12px 20px;border:1px solid #0b0d10;border-radius:8px;background:#e8f84f;font:inherit;font-weight:700;cursor:pointer}
  .price{margin:0 0 20px;font-size:1.1rem}
  .error{color:#b3261e}
`;

export function createDemoServer(lang = 'en') {
  const s = demoStrings[lang] ?? demoStrings.en;
  const page = (title, body) =>
    `<!doctype html><html lang="${lang}"><meta charset="utf-8"><title>${title} · ${s.brand}</title>` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><style>${css}</style>` +
    `<header>${s.brand}</header><main>${body}</main></html>`;

  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host}`);
    response.setHeader('content-type', 'text/html; charset=utf-8');
    if (url.pathname === '/welcome') {
      const email = url.searchParams.get('email') ?? '';
      response.end(
        page(s.welcome, `<h1>${s.welcome}</h1><p>${s.signedAs} <b>${escapeHtml(email)}</b></p>`),
      );
    } else if (url.pathname === '/checkout') {
      response.end(
        page(
          s.checkout,
          `<h1>${s.checkout}</h1><p class="price">${s.item}</p>
<form action="/checkout/result"><button type="submit">${s.pay}</button></form>`,
        ),
      );
    } else if (url.pathname === '/checkout/result') {
      response.end(
        page(s.declined, `<h1 class="error">${s.declined}</h1><p>${s.declinedHint}</p>`),
      );
    } else {
      response.end(
        page(
          s.signUp,
          `<h1>${s.signUp}</h1>
<form action="/welcome">
  <label>${s.email} <input name="email" type="email" required></label>
  <button type="submit">${s.create}</button>
</form>`,
        ),
      );
    }
  });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 4173);
  createDemoServer(process.env.DEMO_LANG).listen(port, '127.0.0.1', () =>
    console.log(`Demo app on http://127.0.0.1:${port}/`),
  );
}
