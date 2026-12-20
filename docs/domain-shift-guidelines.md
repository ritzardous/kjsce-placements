# Move Placement Stats to placd.xyz

Use this checklist in order. **Namecheap connects the name, Vercel serves the site, Firebase signs people in and stores the data, and Search Console tells Google about the move.** Keep using the existing Vercel and Firebase projects.

| Item | Value |
| --- | --- |
| Existing address | `https://kjsce-placements.vercel.app` |
| New main address | `https://placd.xyz` |
| Optional alternate address | `https://www.placd.xyz`, redirected to `https://placd.xyz` |
| Existing Firebase and Google Cloud project | `placement-stats-kjsce` |
| New Google sign-in return URL | `https://placd.xyz/__/auth/handler` |
| New sitemap | `https://placd.xyz/sitemap.xml` |

## 1. Save your way back

- [ ] In Vercel, open the existing project that serves `kjsce-placements.vercel.app`. Under **Deployments**, note the current working production deployment. Keep its link handy.
- [ ] Keep the existing Vercel address running while you set up the new one. Keep the old Firebase and Google sign-in entries during the move.
- [ ] The SEO changes already point to `placd.xyz`. Hold the production release of those changes until the new domain has working HTTPS and you have completed the Google sign-in setup below. If Git pushes to your production branch trigger Vercel builds, wait to push or merge until then.

## 2. Connect the Namecheap domain to the existing Vercel project

1. In Vercel, go to **Project → Settings → Domains → Add Existing**. Enter `placd.xyz` and assign it to **Production** on this project. If asked to pick a primary address, use `placd.xyz`.
2. Open Namecheap in another tab. Go to **Domain List → Manage** beside **placd.xyz**. Under **Domain → Nameservers**, check who manages DNS. If it says **Namecheap BasicDNS**, use **Advanced DNS → Host Records**. If another provider manages DNS, add the records there instead.
3. Add the records Vercel displays for this project. The main domain usually needs an **A Record** with **Host** set to `@`. Copy the **Value** from Vercel, set **TTL** to **Automatic**, and save using the checkmark. If you also add `www.placd.xyz` in Vercel, copy its **CNAME Record** with **Host** set to `www`. If Vercel asks for a verification **TXT** record, copy the exact host and value shown.
4. If Namecheap has a parking or URL redirect record for the exact host you are connecting, remove that conflicting record. Keep mail records and unrelated verification records. There is no need to transfer the domain or change nameservers to use this setup.
5. Return to **Vercel → Settings → Domains** and refresh the status. Wait for the domain to show a valid configuration and open [placd.xyz](https://placd.xyz/) in an incognito window. Continue once the correct site opens over HTTPS without a certificate warning. The old site can keep serving visitors while DNS updates.

[Vercel custom domains](https://vercel.com/docs/domains/working-with-domains/add-a-domain) · [Namecheap host records](https://www.namecheap.com/support/knowledgebase/article.aspx/434/2237/how-do-i-set-up-host-records-for-a-domain/)

## 3. Prepare Google sign-in

1. Open the [Firebase Console](https://console.firebase.google.com/). Select **placement-stats-kjsce → Authentication → Settings → Authorized domains → Add domain**. Enter `placd.xyz` without `https://` or a slash. Save.
2. In [Google Cloud](https://console.cloud.google.com/apis/credentials), select **placement-stats-kjsce**. Open **Google Auth Platform → Clients** or **APIs & Services → Credentials**. Open the existing **Web application** OAuth client already used by Firebase Google sign-in. If there are several clients, match the one with the existing callback in its list before editing.
3. Under **Authorized redirect URIs**, click **Add URI**, paste `https://placd.xyz/__/auth/handler`, and save. Keep the Firebase and old Vercel callback entries. If this client already lists the old website under **Authorized JavaScript origins**, add `https://placd.xyz` there too. That field takes only the origin, with no path.
4. If the Firebase web API key has a **Websites** restriction in Google Cloud, add `https://placd.xyz/*` to its allowed referrers. Keep the existing restrictions and entries. If there is no website restriction, skip this step.
5. In [src/lib/firebase.ts](../src/lib/firebase.ts), extend the existing production check so **both** hosts use their own sign-in helper. Replace `location.hostname === 'kjsce-placements.vercel.app'` with `['kjsce-placements.vercel.app', 'placd.xyz'].includes(location.hostname)`. Keep the existing `import.meta.env.PROD` check and the fallback after the colon.
6. Keep the [Vercel auth proxy](../vercel.json) in place. It already passes `/__/auth/*` to the correct Firebase project. The new domain needs this proxy for same-tab sign-in, especially on Safari. It must serve the helper directly without sending the browser to a different hostname.

**Database:** Use the same Firebase project ID and Vercel environment variables. Accounts, admin roles, existing drafts, experiences, and placement records live in that project. There is no database migration, rules deployment, reseed, or service-account change for this move. Visitors may need to sign in again because the browser stores the old site's session under its old address. Using the same Google account restores access to the same data.

[Firebase redirect sign-in and proxy setup](https://firebase.google.com/docs/auth/web/redirect-best-practices) · [Project authentication notes](authentication.md)

## 4. Prepare analytics and deploy

1. In [src/lib/analytics.ts](../src/lib/analytics.ts), change `analyticsOrigin` to `https://placd.xyz` in the release that switches the primary domain. GA4 and Vercel Web Analytics both use that value.
2. If GA4 is enabled, go to **Google Analytics → Admin → Data streams → existing web stream** and update its website URL to `https://placd.xyz`. Keep the existing measurement ID, consent handling, and Vercel settings. Keep the existing Vercel project for its Web Analytics history.
3. Run `npm test` and `npm run build` from the repository folder. Release the code containing the new SEO metadata and the host changes above through the existing Vercel project.
4. Open the new site in private browsing, then check these items before redirecting the old address:
   - [ ] The homepage opens at `https://placd.xyz/`, and the browser title ends in **Placd**.
   - [ ] **Continue with Google** signs in with an existing account and returns to `placd.xyz`. Repeat on a phone, ideally Safari as well as your usual browser.
   - [ ] Open a protected deep link such as `https://placd.xyz/#2027/companies` before signing in. After Google returns, confirm it opens the same page. Refresh and confirm the session persists.
   - [ ] Open a batch and a company, then check Experiences and an existing draft or bookmark. If you have an admin account, confirm the workspace opens. These checks confirm the app is still reading the same data.
   - [ ] Run `node scripts/verify-placement-seo.mjs --live`. It checks the current production sitemap, canonical URLs, Open Graph data, and the share page against `placd.xyz`.
   - [ ] If analytics is enabled, accept consent in a normal test browser and check GA4 Realtime or DebugView and the Vercel Analytics dashboard for traffic from the new host.

[Project analytics](analytics.md) · [Project deployment](deployment.md)

## 5. Forward old links

1. Once the checks above pass, open **Vercel → Project → Settings → Domains → Edit** beside the old address. If the redirect option is available, choose **Redirect to** and select `placd.xyz`. Use a permanent **301** for the migration. If the default `.vercel.app` entry cannot be edited there, configure a host-specific permanent redirect in the project and deploy it. Match only the old hostname so the new site does not redirect to itself. Keep the old hostname attached.
2. If you added `www.placd.xyz`, redirect it to `placd.xyz` too. Both addresses should have HTTPS.
3. In an incognito window, open the old homepage, an old placement-result URL, and an old link ending in `/#2027/companies`. Check that each lands on its equivalent page with the new hostname. To check a specific redirect in PowerShell, copy an existing placement URL from the sitemap and run `curl.exe -I "OLD_URL_HERE"` with its old hostname. Expect one permanent redirect with a `Location` that contains the same path on `placd.xyz`. Verify a link with a query string as well.
4. Keep the old redirects for at least one year. Leave the site's new canonical URLs and sitemap on `placd.xyz`.

**If Vercel has no redirect option for the old domain:** Open [vercel.json](../vercel.json). Paste this block immediately after the `"outputDirectory": "dist",` line, then deploy that change. The hostname condition limits the rule to the old address, and `:path*` carries the page path to the new address.

```json
  "redirects": [
    {
      "source": "/:path*",
      "has": [{ "type": "host", "value": "kjsce-placements.vercel.app" }],
      "destination": "https://placd.xyz/:path*",
      "statusCode": 301
    }
  ],
```

[Vercel domain redirects](https://vercel.com/docs/domains/working-with-domains/deploying-and-redirecting) · [Google site-move guidance](https://developers.google.com/search/docs/crawling-indexing/site-move-with-url-changes)

## 6. Tell Google Search Console

1. Open [Search Console](https://search.google.com/search-console/) with the Google account that owns the old property. Click the property dropdown, then **Add property → Domain**. Enter `placd.xyz` and copy the DNS TXT value Google gives you.
2. In Namecheap **Advanced DNS → Host Records**, add a **TXT Record** with **Host** `@`, the exact Google value, and **TTL** **Automatic**. Keep this alongside any existing TXT records. Return to Google and click **Verify** after the record is visible. This ownership step can be done before the website move.
3. In the new `placd.xyz` property, open **Sitemaps** and submit `https://placd.xyz/sitemap.xml`. Use **URL Inspection → Test Live URL** for the homepage, one batch page, and one public company page. Request indexing for those representative URLs if you want to start there. Google will discover the rest from the sitemap.
4. With permanent redirects working and both properties verified under the same account, select the old `https://kjsce-placements.vercel.app/` property. Open **Settings → Change of Address**, choose the new property, and follow Google's checks. Keep the old property for monitoring. If the tool fails a redirect or ownership check, correct that item and retry.
5. Update links in places you control, such as the GitHub repository website field, social bios, pinned messages, and college resource pages. Over the following weeks, watch **Pages**, **Sitemaps**, and **Performance** for both properties. Search traffic may fluctuate while Google processes the move.

[Search Console ownership verification](https://support.google.com/webmasters/answer/9008080) · [Change of Address](https://support.google.com/webmasters/answer/9370220)

## If anything breaks

| Symptom | First thing to check |
| --- | --- |
| Vercel says the domain is invalid | Compare the published DNS records with the values Vercel shows. Check for parking records or an edit made at the wrong DNS provider. |
| Google says `auth/unauthorized-domain` | Check that `placd.xyz` was added inside Firebase Authentication for **placement-stats-kjsce**. |
| Google says `redirect_uri_mismatch` | Check the exact callback `https://placd.xyz/__/auth/handler` on the existing OAuth client. |
| Sign-in returns but never finishes | Check the production hostname condition and the Vercel auth proxy. Try again in private browsing on Safari. |
| Site opens but data or existing drafts look missing | Check that the deployment points to the same Firebase project and that you used the same Google account. |
| Old links go to the new homepage regardless of path | Fix the redirect before using Change of Address. A company link must keep its company path. |

If the new site fails before forwarding is enabled, let visitors keep using the old address while you fix it. If forwarding has already started, remove the old-host redirect and restore the last working Vercel deployment if needed. If you already submitted Change of Address and are abandoning the move, follow Google's cancellation steps after undoing the redirect. Leave Firebase data in place.
