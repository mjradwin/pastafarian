import fs from 'node:fs';
import dayjs from 'dayjs';
import { matomoTrack } from './analytics.js';
import { makeEvents, eventJsonLD, holidayHash } from './events.js';
import { makeETag } from './etag.js';
import { prefersMarkdown, sendMarkdown, homepageMarkdown } from './markdown.js';

// Small enough (6 KB) to inline in the page. The package doesn't export its
// minified browser build, so locate it relative to package.json
const autocompleterJs = fs.readFileSync(
  new URL('autocomplete.min.js', import.meta.resolve('autocompleter/package.json')), 'utf8')
  .replace(/\/\/# sourceMappingURL=.*\s*$/, '');

export async function homepage(ctx) {
  const today = dayjs();
  const markdown = prefersMarkdown(ctx);
  ctx.response.etag = makeETag(ctx, {
    today: today.format('YYYYMMDD'),
    holidayHash,
    ...(markdown && {format: 'markdown'}),
  });
  ctx.status = 200;
  if (ctx.fresh) {
    ctx.status = 304;
    return;
  }
  const upcoming = makeEvents(today, today.add(7, 'd'));
  for (const ev of upcoming) {
    ev.jsonLD = eventJsonLD(ev);
  }
  const ev = upcoming.shift();
  if (markdown) {
    matomoTrack(ctx, 'Pastafarian Holiday Calendar');
    return sendMarkdown(ctx, homepageMarkdown(today, ev, upcoming));
  }
  const y1 = upcoming[0].d.year();
  const y2 = upcoming.at(-1).d.year();
  const yearStr = y1 === y2 ? y1 : `${y1}-${y2}`;
  matomoTrack(ctx, 'Pastafarian Holiday Calendar');
  return ctx.render('homepage', {
    today,
    ev,
    yearStr,
    upcoming,
    autocompleterJs,
  });
}
