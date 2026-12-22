# Search visibility

[Documentation index](README.md) · [Deployment](deployment.md) · [Features and routes](features.md)

## Current public search surface

The public, canonical landing page is `https://placd.xyz/`. Its HTML provides a concise KJSCE placement title and description, a canonical URL, Open Graph/Twitter sharing metadata, and `WebSite` microdata directly in `index.html`. The XML sitemap lists the homepage and the approved public placement pages, and `robots.txt` advertises that sitemap.

Placd is the preferred site name. The homepage also identifies the domain name and the former Placement Stats KJSCE brand. The landing copy and approved public directory use both names of the engineering school and their abbreviations. Each public company page puts the company name, placement topic, college and graduating year in its title.

The generated `/share/` page exists for social previews, not as a second search result. It carries `noindex, follow` and the landing page's canonical URL.

## Indexing boundaries

The application uses hash-based routes. URL fragments are not separate server paths, so the statistics, company, branch and experience routes do not currently have independent crawlable HTML documents or sitemap entries. Statistics are loaded after verified sign-in from Firestore; exposing their contents in pre-rendered pages would change the current access boundary and requires an explicit product/security decision. The sitemap must not claim those routes are independently indexable.

Do not add keyword lists, fabricated salary figures, unreviewed recruiter claims, or structured data for content that is not present to users. The year range and topic descriptions in search metadata should be revisited when the public experience or supported data coverage changes.

## External setup after deployment

1. Verify ownership of the actual production hostname in Google Search Console using a maintainer-approved verification method.
2. Submit `https://placd.xyz/sitemap.xml` in Search Console and inspect the canonical landing URL.
3. If the production hostname changes, update the canonical, Open Graph, and `WebSite` microdata URLs in `index.html`, `public/sitemap.xml`, `public/robots.txt`, and the origin in `scripts/placement-seo.mjs` together. Confirm the deployment's redirect/canonical behavior before submitting the new sitemap.
4. Monitor indexing, query coverage and Core Web Vitals in Search Console. Repository metadata cannot guarantee rankings or indexing.

The homepage includes the maintainer-supplied Google Search Console verification meta tag directly in `index.html`'s `<head>`. Retain it while the URL-prefix property uses HTML-tag verification. The tag is public ownership proof; it is not a server credential. Deploying it does not confirm that ownership verification, sitemap submission or indexing requests have been completed in Search Console; those steps remain with the property owner.

## Approved placement search pages

The build reads the optional server-side Vercel build variable APPROVED_PLACEMENT_SEARCH_JSON. This must be a reviewed export of on-campus selections approved for public indexing. Never populate it directly from the private dataset. The generator uses no Firebase credentials, API calls or Firestore reads. Its HTML and sitemap are served as static files. The signed-in dashboard remains separate.

Each export row has year (2025, 2026 or 2027), company (display name), key (the exact dashboard company key), and candidates (an array of approved display names). Combine all approved entries for one company and batch into one row. An explicitly empty export makes the directory noindex and leaves only the homepage in the sitemap. Remove names from the export and redeploy if approval is withdrawn, then request removal of outdated Google results as needed.

After the first approved release, submit the sitemap and inspect representative company URLs in Search Console. In Search Console Performance, filter Page with the regex /placements/(2025|2026|2027)/ and export a 28-day baseline. Repeat per batch and compare impressions, clicks and CTR against the prior 28 days. For branded queries and remembered spellings, use the Query regex `(?i)\bplacd(?:[ .]+xyz)?\b|\bplaced[ .]+xyz\b|placement\s+stats\s+kjsce`. For college queries use `(?i)\b(kjsce|kjsse|somaiya)\b`. For company queries, filter by the corresponding public company page and inspect its query report. Indexing and rankings depend on Google.

The default production export is derived from the three maintainer-approved source snapshots in scripts/approved-placement-export.mjs. Class of 2025 requires an explicit on-campus label. Unlabeled Class of 2026 and 2027 records are included by maintainer approval, with known off-campus records excluded. If the local snapshot changes, the build retrieves the pinned repository revision and verifies its hash. The previous production deployment stays available if the approved snapshot cannot be verified. Update the snapshot approval and revision together. To withdraw a listing, deploy an updated approved export or disable listings before requesting search removal. Set APPROVED_PLACEMENT_SEARCH_JSON to [] to turn off the public listings.

The public results show a first-and-last-name form for names with middle words and preserve the approved full name alongside it. The company and batch heading is followed by a direct link to the signed-in company view. The public page remains the canonical search landing page.

The public footer links to the placement directory when listings exist. Company pages link to matching company pages in other batches. Search Console measures organic impressions and clicks. Existing GA4 page views group entries from the static pages under the /placements/ referrer without sending company paths, queries, or candidate names. The directory itself loads no analytics script.

## Outreach draft

Subject: Public KJSCE placement results by batch

Hi, Placd has published the approved on-campus results for the Classes of 2025, 2026, and 2027. Students can browse by batch and company at https://placd.xyz/placements/. If you maintain a placement or alumni resources page, could you include this link where it would help students find the results?
