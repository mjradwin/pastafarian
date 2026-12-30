import {after, before, test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {app} from '../app.js';
import {rawEvents, holidayHash} from '../events.js';
import {holidaysLastmod, holidaysLastmodHash} from '../sitemap.js';

const CHROME_ACCEPT = 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8';
let server;

before(async () => {
  app.silent = true;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
});
after(() => {
  server.close();
  server.closeAllConnections();
});

// The curl User-Agent is on the robots list, so tests never send analytics
async function get(path, accept = '*/*', headers = {}) {
  const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    headers: {'User-Agent': 'curl/8.0', 'Accept': accept, ...headers},
  });
  return {res, status: res.status, type: res.headers.get('content-type'), body: await res.text()};
}

function assertVaryAccept(res) {
  const vary = (res.headers.get('vary') ?? '').toLowerCase().split(/\s*,\s*/);
  assert.ok(vary.includes('accept'), `Vary: ${vary}`);
}

const visibleText = (html) => html
    .replace(/<head>[\s\S]*?<\/head>/, '')
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/g, '')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function assertHeadings(html) {
  const levels = [...html.matchAll(/<h([1-6])\b/g)].map((m) => +m[1]);
  assert.equal(levels[0], 1);
  assert.equal(levels.filter((n) => n === 1).length, 1);
  levels.reduce((prev, cur) => {
    assert.ok(cur <= prev + 1, `heading skips from h${prev} to h${cur}`);
    return cur;
  });
}

for (const accept of [
  'text/markdown',
  'text/markdown, text/html, */*',
  'text/html;q=0.5, text/markdown',
]) {
  test(`homepage is Markdown for Accept: ${accept}`, async () => {
    const {res, status, type, body} = await get('/', accept);
    assert.equal(status, 200);
    assert.equal(type, 'text/markdown; charset=utf-8');
    assertVaryAccept(res);
    assert.match(body, /^# Pastafarian Holiday Calendar\n/);
    assert.equal(body.match(/^- \w{3}, \w+ \d+, \d{4}: \[/gm).length, 7);
    assert.doesNotMatch(body, /undefined|<html/);
  });
}

for (const accept of [
  'text/html', '*/*', CHROME_ACCEPT,
  'text/html, text/markdown', 'text/html, text/markdown;q=0.5', 'text/html, text/markdown;q=0',
]) {
  test(`homepage is HTML for Accept: ${accept}`, async () => {
    const {res, status, type, body} = await get('/', accept);
    assert.equal(status, 200);
    assert.equal(type, 'text/html; charset=utf-8');
    assertVaryAccept(res);
    assert.match(body, /^<!DOCTYPE html>/);
  });
}

for (const path of ['/2027-03-04', '/any-name-2027-01-01']) {
  test(`${path} is Markdown or HTML, and not in shared caches`, async () => {
    const md = await get(path, 'text/markdown');
    assert.equal(md.status, 200);
    assert.equal(md.type, 'text/markdown; charset=utf-8');
    assert.match(md.body, /^# .+\n\n.+ is a Pastafarian Holy Day on \w+, \w+ \d+, 2027\.\n/);
    assert.match(md.body, /^- Previous: \[.+, 202\d$/m);
    assert.match(md.body, /^- Next: \[.+, 2027$/m);

    const html = await get(path, CHROME_ACCEPT);
    assert.equal(html.type, 'text/html; charset=utf-8');
    for (const {res} of [md, html]) {
      assertVaryAccept(res);
      assert.equal(res.headers.get('cache-control'), 'private');
    }
  });
}

test('every holiday page renders as Markdown', async () => {
  const dates = Object.keys(rawEvents).filter((d) => d >= '2026');
  for (const date of dates) {
    const {status, body} = await get(`/${date}`, 'text/markdown');
    assert.equal(status, 200, date);
    assert.doesNotMatch(body, /undefined|null|\[object/, date);
  }
});

for (const path of ['/', '/2027-03-04']) test(`${path} representations have separate ETags`, async () => {
  const html = await get(path, 'text/html');
  const md = await get(path, 'text/markdown');
  const etag = md.res.headers.get('etag');
  assert.notEqual(etag, html.res.headers.get('etag'));
  // fetch adds Cache-Control: no-cache to conditional requests unless one is set
  const cond = {'If-None-Match': etag, 'Cache-Control': 'max-age=0'};
  const same = await get(path, 'text/markdown', cond);
  assert.equal(same.status, 304);
  assertVaryAccept(same.res);
  assert.equal((await get(path, 'text/html', cond)).status, 200);
});

test('homepage has content, sequential headings and metadata without JavaScript', async () => {
  const {body} = await get('/', 'text/html');
  assert.ok(visibleText(body).length >= 500);
  assertHeadings(body);
  assert.match(body, /<html lang="en">/);
  assert.match(body, /<link rel="canonical" href="https:\/\/www\.pastafariancalendar\.com\/">/);
  assert.match(body, /<meta property="og:type" content="website">/);
  const image = /<meta property="og:image" content="([^"]+)">/.exec(body)[1];
  const {status, type} = await get(new URL(image).pathname);
  assert.equal(status, 200);
  assert.equal(type, 'image/png');
});

for (const path of ['/holidays', '/about', '/privacy', '/2027-01-01']) {
  test(`${path} has its main text in the HTML`, async () => {
    const {status, type, body} = await get(path, CHROME_ACCEPT);
    assert.equal(status, 200);
    assert.equal(type, 'text/html; charset=utf-8');
    const main = /<main>[\s\S]*<\/main>/.exec(body)[0];
    assert.ok(visibleText(main).length >= 200);
    assertHeadings(body);
  });
}

test('/holidays lists this month and next', async () => {
  const {body} = await get('/holidays');
  const dates = [...body.matchAll(/<li><time datetime="(\d{4}-\d\d-\d\d)"/g)].map((m) => m[1]);
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const first = iso(new Date(now.getFullYear(), now.getMonth(), 1));
  const last = iso(new Date(now.getFullYear(), now.getMonth() + 2, 0));
  assert.deepEqual(dates, Object.keys(rawEvents).filter((d) => d >= first && d <= last).sort());
});

for (const path of ['/no-such-page', '/i/no-such-file.css', '/2017-06-01']) {
  test(`${path} is a 404 in Markdown or HTML`, async () => {
    const md = await get(path, 'text/markdown');
    assert.equal(md.status, 404);
    assert.equal(md.type, 'text/markdown; charset=utf-8');
    assertVaryAccept(md.res);
    assert.match(md.body, /^# Error 404: Not Found\n/);
    assert.match(md.body, /\/llms\.txt\)/);
    assert.match(md.body, /\/sitemap\.xml\)/);

    const html = await get(path, CHROME_ACCEPT);
    assert.equal(html.status, 404);
    assert.equal(html.type, 'text/html; charset=utf-8');
    assertVaryAccept(html.res);
    assert.match(html.body, /^<!DOCTYPE html>/);
  });
}

test('missing files are not cached as immutable', async () => {
  for (const accept of ['text/markdown', 'text/html']) {
    const {res} = await get('/i/no-such-file.css', accept);
    assert.doesNotMatch(res.headers.get('cache-control') ?? '', /public/);
  }
});

test('other errors keep their status and explain themselves in Markdown', async () => {
  const {status, type, body} = await get('/events.json?start=bogus', 'text/markdown');
  assert.equal(status, 400);
  assert.equal(type, 'text/markdown; charset=utf-8');
  assert.match(body, /Date must match format YYYY-MM-DD/);
});

test('JSON clients still get JSON errors', async () => {
  const {status, type} = await get('/no-such-page', 'application/json');
  assert.equal(status, 404);
  assert.match(type, /^application\/json/);
});

test('llms.txt follows the llmstxt.org format', async () => {
  const {status, type, body} = await get('/llms.txt');
  assert.equal(status, 200);
  assert.equal(type, 'text/plain; charset=utf-8');
  assert.match(body, /^# .+\n\n> .+\n/);
  assert.equal(body.match(/^# /gm).length, 1);
  assert.match(body, /^## When to use this$/m);
  // Each H2 section is an optional paragraph and then a list of links
  for (const section of body.split(/^## .+$/m).slice(1)) {
    const lines = section.split('\n').filter(Boolean);
    const list = lines.slice(lines.findIndex((s) => s.startsWith('- ')));
    assert.ok(list.length > 0);
    for (const line of list) {
      assert.match(line, /^- \[[^\]]+\]\(https:\/\/www\.pastafariancalendar\.com\/[^)]*\): .+/);
    }
  }
  const lastYear = Object.keys(rawEvents).sort().at(-1).substring(0, 4);
  assert.ok(body.includes(`through ${lastYear}.`), 'llms.txt must state the last year in the data');
});

test('every llms.txt link works', async () => {
  const body = fs.readFileSync(new URL('../static/llms.txt', import.meta.url), 'utf8');
  for (const [, href] of body.matchAll(/\]\((https:[^)]+)\)/g)) {
    const url = new URL(href);
    assert.equal((await get(url.pathname + url.search)).status, 200, href);
  }
});

test('JSON endpoints match their llms.txt descriptions', async () => {
  const events = JSON.parse((await get('/events.json?start=2027-01-01&end=2027-01-31')).body);
  assert.equal(events.length, 31);
  assert.equal(events[0].start, '2027-01-01');
  assert.ok(events.every((ev) => ev.title && ev.url.startsWith('/')));
  const holidays = JSON.parse((await get('/holidays.json')).body);
  assert.ok(holidays.length > 0);
  assert.ok(holidays.every((h) => h.day && h.value && h.subject && h.url));
});

test('sitemap index lists every year of holidays, newest first', async () => {
  const {status, body} = await get('/sitemap.xml');
  assert.equal(status, 200);
  const years = [...body.matchAll(/<loc>[^<]+\/sitemap-(\d{4})\.xml<\/loc>/g)].map((m) => m[1]);
  const expected = [...new Set(Object.keys(rawEvents).map((d) => d.substring(0, 4)))].sort().reverse();
  assert.deepEqual(years, expected);
  for (const year of years) {
    const urls = (await get(`/sitemap-${year}.xml`)).body.match(/<loc>/g) ?? [];
    assert.equal(urls.length, Object.keys(rawEvents).filter((d) => d.startsWith(year)).length, year);
  }
});

test('sitemaps use the date the holiday data last changed', async () => {
  assert.equal(holidayHash, holidaysLastmodHash,
      'data/pastafarian.yaml changed: update holidaysLastmod to today and ' +
      `holidaysLastmodHash to '${holidayHash}' in sitemap.js`);
  assert.match(holidaysLastmod, /^\d{4}-\d\d-\d\d$/);
  for (const path of ['/sitemap.xml', '/sitemap-2027.xml']) {
    const {body} = await get(path);
    const lastmods = new Set([...body.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)].map((m) => m[1]));
    assert.deepEqual([...lastmods], [holidaysLastmod], path);
  }
});
