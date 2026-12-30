import dayjs from 'dayjs';
import { makeETag } from './etag.js';
import { isoDateStringToDate, makeEvent, eventJsonLD } from './events.js';
import { matomoTrack } from './analytics.js';
import { prefersMarkdown, sendMarkdown, eventMarkdown } from './markdown.js';

export async function eventDetailApp(ctx) {
  const rpath = ctx.request.path;
  const tail = rpath.substring(rpath.length - 10);
  const d = isoDateStringToDate(tail);
  const ev = makeEvent(d);
  if (ev) {
    const pageTitle = ev ? `${ev.subject} ${d.format('YYYY')}` : 'Unknown';
    matomoTrack(ctx, pageTitle);
  }
  ctx.type = 'html';
  const today = dayjs();
  const markdown = prefersMarkdown(ctx);
  // Shared caches such as Cloudflare ignore Vary: Accept, so they would serve
  // whichever of HTML or Markdown they stored first to everyone
  ctx.set('Cache-Control', 'private');
  if (!ev) {
    ctx.status = 404;
    const title = `Unknown Pastafarian Holy Day on ${d.format('MMMM D, YYYY')}`;
    if (markdown) {
      ctx.throw(404, title); // rendered by markdownErrors
    }
    return ctx.render('tbd', {
      title,
      d,
      today,
    });
  }
  ctx.response.etag = makeETag(ctx, markdown ? {format: 'markdown'} : {});
  ctx.status = 200;
  if (ctx.fresh) {
    ctx.status = 304;
    return;
  }
  const prev = makeEvent(d.add(-1, 'day'));
  const next = makeEvent(d.add(1, 'day'));
  if (markdown) {
    return sendMarkdown(ctx, eventMarkdown(ev, prev, next));
  }
  return ctx.render('event', {
    title: `${ev.subject} ${d.format('YYYY')} | Pastafarian Holidays`,
    d,
    ev,
    prev,
    next,
    jsonLD: eventJsonLD(ev),
    today,
  });
}
