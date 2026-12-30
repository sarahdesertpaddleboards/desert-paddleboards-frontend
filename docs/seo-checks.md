# SEO checks

## Before pushing

```bash
VITE_API_BASE_URL=/ pnpm build
pnpm check:jsonld
```

`check:jsonld` reads every built page's JSON-LD and fails on invalid JSON, an
unknown schema.org `@type`, or an Event missing a required field (offset
start date, location, offer URL and availability, organizer, and so on). It
prints a warning for an Event with no `endDate` or no price.

## After a deploy: Google's Rich Results Test

1. Open https://search.google.com/test/rich-results
2. Paste a live URL and click **Test URL**. Good pages to try:
   - a venue with dates, e.g. `https://desertpaddleboards.com/locations/<venue-slug>`
   - `https://desertpaddleboards.com/calendar` (many Events)
   - a city page, e.g. `https://desertpaddleboards.com/scottsdale-sound-bath` (FAQ)
   - the homepage (business node only, which shows no rich result but should
     have no errors)
3. Expect **Events** detected on venue and calendar pages and **FAQ** on city
   pages. Open each item: errors (red) block the rich result and need fixing;
   warnings (yellow, e.g. "Missing field performer") are optional.
4. **View tested page → More info → JSON-LD** shows exactly what Google read.

For the raw markup against the full schema.org vocabulary, paste the same URL
into https://validator.schema.org.

Until `desertpaddleboards.com` points at Cloudflare, test the
`https://desert-paddleboards.pages.dev/...` copy of each URL instead.
In Search Console, **Enhancements → Events / FAQ** reports problems across the
whole site a few days after Google recrawls.
