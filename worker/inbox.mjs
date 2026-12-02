// Reader submissions: validated, rate limited, and stored privately in D1.

import { inboxKinds, rateLimitedPage, sentPage, suggestionCategories, suggestPage } from '../src/render.mjs';

const MAX_BODY = 16 * 1024;
const categories = new Set(suggestionCategories.map(([id]) => id));
const clean = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max);

// Accepts only paths on this site, so the thank-you page can't link elsewhere.
export function sitePath(value) {
  const path = clean(value, 300);
  if (!path) return '';
  try {
    const url = new URL(path, 'https://example.invalid');
    if (url.origin !== 'https://example.invalid' || !url.pathname.startsWith('/')) return '';
    return url.pathname;
  } catch {
    return '';
  }
}

function validate(form) {
  const kind = clean(form.get('kind'), 20);
  if (!inboxKinds.includes(kind)) return { error: 'Choose one of the forms on this page.' };
  const values = {
    kind,
    page: sitePath(form.get('page')),
    helpful: form.get('helpful') === 'yes' ? 1 : form.get('helpful') === 'no' ? 0 : null,
    category: categories.has(clean(form.get('category'), 40)) ? clean(form.get('category'), 40) : null,
    link: clean(form.get('link'), 500),
    message: clean(form.get('message'), 4000),
    contact: clean(form.get('contact'), 200),
  };
  if (kind === 'useful' && values.helpful === null) return { values, error: 'Choose Yes or No.' };
  if (kind === 'suggestion') {
    try {
      const url = new URL(values.link);
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('scheme');
    } catch {
      return { values, error: 'Add a link that starts with http:// or https://.' };
    }
  } else values.link = '';
  if (['correction', 'removal', 'feedback'].includes(kind) && !values.message) return { values, error: 'Add a message so we know what to look at.' };
  if (values.contact && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.contact)) return { values, error: 'Check the email address, or leave it empty.' };
  return { values };
}

const html = (body, status) => new Response(body, {
  status,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' },
});
const seeOther = (url, kind, page) => {
  const target = new URL('/discover/suggest/sent/', url.origin);
  target.searchParams.set('kind', kind);
  if (page) target.searchParams.set('page', page);
  return new Response(null, { status: 303, headers: { location: target.toString(), 'cache-control': 'no-store' } });
};

export async function handleInbox(request, env, url, ctx) {
  const origin = request.headers.get('origin');
  if (origin && origin !== url.origin) return new Response('Forbidden', { status: 403 });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return new Response('Message too long', { status: 413 });
  const type = request.headers.get('content-type') ?? '';
  if (!type.startsWith('application/x-www-form-urlencoded') && !type.startsWith('multipart/form-data')) {
    return new Response('Unsupported form', { status: 415 });
  }
  const form = await request.formData();
  // Bots tend to fill every field. People never see this one.
  if (clean(form.get('website'), 200)) return seeOther(url, 'feedback', '');
  if (env.READER_RATE_LIMITER) {
    const key = request.headers.get('cf-connecting-ip') ?? 'unknown';
    const { success } = await env.READER_RATE_LIMITER.limit({ key });
    if (!success) return html(rateLimitedPage(ctx), 429);
  }
  const { values, error } = validate(form);
  if (error) {
    const kind = values?.kind ?? 'feedback';
    if (kind === 'useful') return seeOther(url, 'useful', values.page);
    return html(suggestPage(ctx, { page: values?.page ?? '', error: { kind, text: error }, values: values ?? {} }), 400);
  }
  await env.DB.prepare(`INSERT INTO reader_inbox (kind, page, helpful, category, link, message, contact) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(values.kind, values.page || null, values.helpful, values.category, values.link || null, values.message || null, values.contact || null).run();
  return seeOther(url, values.kind, values.page);
}

export function sentFromQuery(ctx, url) {
  const kind = inboxKinds.includes(url.searchParams.get('kind')) ? url.searchParams.get('kind') : 'feedback';
  return sentPage(ctx, { kind, page: sitePath(url.searchParams.get('page')) });
}
