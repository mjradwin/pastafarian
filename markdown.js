import {STATUS_CODES} from 'node:http';

const baseUrl = 'https://www.pastafariancalendar.com';

/**
 * Content negotiation between HTML (the default) and Markdown.
 * Marks the response as varying by Accept, whichever one is chosen.
 * @param {any} ctx
 * @return {boolean}
 */
export function prefersMarkdown(ctx) {
  ctx.vary('Accept');
  return ctx.accepts('text/html', 'text/markdown') === 'text/markdown';
}

/**
 * @param {any} ctx
 * @param {string} body
 */
export function sendMarkdown(ctx, body) {
  ctx.type = 'text/markdown; charset=utf-8';
  ctx.body = body;
}

/**
 * Middleware that renders errors as Markdown for clients that prefer it.
 * For other clients the error is rethrown for koa-error to handle.
 * @param {any} ctx
 * @param {function(): Promise<void>} next
 */
export async function markdownErrors(ctx, next) {
  try {
    await next();
    if (ctx.status === 404 && !ctx.body) {
      ctx.throw(404);
    }
  } catch (err) {
    // Don't cache errors: the router may already have set a long max-age, and
    // shared caches such as Cloudflare ignore Vary: Accept
    ctx.set('Cache-Control', 'private');
    if (!prefersMarkdown(ctx)) {
      throw err;
    }
    ctx.app.emit('error', err, ctx);
    const status = typeof err.status === 'number' ? err.status : 500;
    const reason = STATUS_CODES[status];
    ctx.status = status;
    sendMarkdown(ctx, errorMarkdown(status, reason, err.expose ? err.message : reason));
  }
}

function errorMarkdown(status, reason, message) {
  const explanation = status === 404 ?
    'The page you requested does not exist on the Pastafarian Calendar website.' :
    'The Pastafarian Calendar website could not complete this request.';
  const detail = message === reason ? '' : `\n${message}\n`;
  return `# Error ${status}: ${reason}

${explanation}
${detail}
## Where to go next

- [Guide for agents](${baseUrl}/llms.txt): how to look up holy days by date
- [Sitemap](${baseUrl}/sitemap.xml): every holy day page
- [Home page](${baseUrl}/): today's holy day and the week ahead
`;
}

function eventLink(ev) {
  return `[${ev.title}](${baseUrl}${ev.url})`;
}

/**
 * @param {import('dayjs').Dayjs} today
 * @param {any} ev today's event
 * @param {any[]} upcoming
 * @return {string}
 */
export function homepageMarkdown(today, ev, upcoming) {
  const desc = ev.desc ? `\n${ev.desc} ([more](${ev.url2}))\n` : '';
  const rows = upcoming.map((e) => `- ${e.d.format('ddd, MMMM D, YYYY')}: ${eventLink(e)}`);
  return `# Pastafarian Holiday Calendar

Pastafarian holidays are observed by adherents of Pastafarianism, a social
movement that promotes a light-hearted view of religion. There is a holy day
for every day of the year.

## Today: ${today.format('dddd, MMMM D, YYYY')}

${eventLink(ev)}
${desc}
## Upcoming Holy Days

${rows.join('\n')}

## Calendar Feed

Subscribe in any app that supports iCalendar (.ics) files:
<${baseUrl}/feed.ics>

## More

- [Holiday calendar](${baseUrl}/holidays)
- [About](${baseUrl}/about)
- [Privacy](${baseUrl}/privacy)
- [Guide for agents](${baseUrl}/llms.txt): JSON endpoints and when to use this site
`;
}
