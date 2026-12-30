/* eslint-disable require-jsdoc */
import dayjs from 'dayjs';
import {basename} from 'node:path';
import {makeEvent, holidayHash, rawEvents} from './events.js';
import {makeETag} from './etag.js';

const baseUrl = 'https://www.pastafariancalendar.com';

// Every year that has holidays, newest first
const years = [...new Set(Object.keys(rawEvents).map((date) => date.substring(0, 4)))]
    .sort().reverse();

// When data/pastafarian.yaml last changed, and its hash at that time. This can't
// use the file's mtime, because DigitalOcean's build resets that to 1980.
// `npm test` fails if the file changes and these aren't updated.
export const holidaysLastmod = '2026-12-30';
export const holidaysLastmodHash = 'Jme-RFFTGB17pAi3m45enw';

export async function sitemap(ctx) {
  const page = basename(ctx.request.path);
  ctx.set('Cache-Control', 'public, max-age=604800'); // 7 days
  ctx.type = 'text/xml; charset=utf-8';
  ctx.response.etag = makeETag(ctx, {
    year: new Date().getFullYear(),
    holidayHash,
  });
  ctx.status = 200;
  if (ctx.fresh) {
    ctx.status = 304;
    return;
  }
  ctx.body = (page === 'sitemap.xml') ? sitemapIndex() : sitemapYear(page);
}

function sitemapIndex() {
  let body = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
`;
  for (const year of years) {
    body += `<sitemap>
  <loc>${baseUrl}/sitemap-${year}.xml</loc>
  <lastmod>${holidaysLastmod}</lastmod>
</sitemap>
`;
  }
  body += '</sitemapindex>\n';
  return body;
}

function sitemapYear(page) {
  const matches = /(\d\d\d\d)\.xml$/.exec(page);
  const year = matches ? +(matches[1]): new Date().getFullYear();
  const startDt = dayjs(new Date(year, 0, 1));
  const endDt = dayjs(new Date(year + 1, 0, 1));
  let body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
`;
  for (let d = startDt; d.isBefore(endDt); d = d.add(1, 'day')) {
    const event = makeEvent(d);
    if (!event) {
      continue;
    }
    body += `<url>\n <loc>https://www.pastafariancalendar.com${event.url}</loc>\n`;
    body += ` <lastmod>${holidaysLastmod}</lastmod>\n`;
    body += '</url>\n';
  }
  body += '</urlset>\n';
  return body;
}
