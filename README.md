# Pastafarian Calendar

The web server behind [pastafariancalendar.com](https://www.pastafariancalendar.com/), a calendar of Pastafarian (Church of the Flying Spaghetti Monster) holy days, with one for every day of the year.

Besides the web pages, it offers an [iCalendar feed](https://www.pastafariancalendar.com/feed.ics), JSON endpoints and Markdown versions of some pages. [llms.txt](https://www.pastafariancalendar.com/llms.txt) describes them.

## Running it

Requires Node.js 26.

```sh
npm ci
npm start   # http://localhost:8080, or set NODE_PORT
npm test
```

Page views are reported to the site's live analytics, even from a local server.

## Holiday data

The holidays are in `data/pastafarian.yaml`, one per date, with optional descriptions and links in `data/more.yaml`. After editing the holidays, run `npm test`: it tells you what to update in `sitemap.js`.

## License

BSD-2-Clause
