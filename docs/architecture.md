# Architecture

[Documentation index](README.md) · [Database](database.md) · [API](api-reference.md)

## Components

Company directory consumers share one account-scoped realtime listener to `companyDirectory/current`. This compact, validated projection contains names, years and optional company profiles/hiring, never student or creator metadata. Company creation, hiring changes and supported catalog repairs update it atomically with their source records. The listener remains connected for two minutes after its last consumer leaves; account changes release the previous listener. Snapshots populate the picker's five-minute in-memory cache. Hiring updates remain live. During rollout only, missing publications or undeployed rules fall back to the original company collection. Quota failures do not trigger that expensive fallback. See [directory publication and rollout](database.md#compact-company-directory).

This is a Vite React application with a trusted Firebase-backed service layer, not an Express server. `src/app/main.tsx` mounts the app; `src/app/App.tsx` composes theme, authentication, notification and recovery providers. Hash routing in `src/app/routing.ts` avoids individual server routes for dashboard pages.

| Component | Responsibility | Source |
| --- | --- | --- |
| Public landing | Curated examples, Google entry, lazy graphics/fallbacks | `src/landing/` |
| Portal | Home, account, batch navigation and guards | `src/app/` |
| Dashboard | Snapshot loading, company/branch/candidate/timeline views | `src/dashboard/` |
| Experiences | Editor, reader, directory and moderation | `src/procedures/` |
| Community/inbox | Paged reads, bookmarks, contributions, notifications | `src/community/`, `src/notifications/` |
| Administration | Users, imports, quality, audit and analytics | `src/admin/`, `functions/src/admin*.ts` |
| Domain contracts | Validation, statistics, publication and identities | `shared/` |
| Backend adapters | HTTP and callable wrappers | `api/procedures.mjs`, `functions/src/http.ts`, `functions/src/index.ts` |
| Maintenance | Source builders, seeding, rules, roles and verification | `scripts/` |

`functions/` contains shared backend code as well as Cloud Functions wrappers. Vercel imports its compiled HTTP module; Cloud Functions is not required for production. Emulator mode selects callables. Both transports delegate to shared services. The callable wrapper sets `asia-south1` and `maxInstances: 10`; these settings do not configure Vercel.

## Publication and read flow

```mermaid
sequenceDiagram
  participant T as Trusted publisher
  participant F as Firestore
  participant R as React repository
  T->>T: Validate source and calculate statistics
  T->>F: Stage private source, metadata and chunks
  T->>F: Reconcile records and dashboard
  T->>F: Transactionally activate version pointer
  R->>F: Get batch manifest from server
  R->>F: Get pinned version and chunks
  R->>R: Concatenate, SHA-256 check, schema validation
  R->>R: Cache by user, year and active version
  F-->>R: Manifest listener signals changed version
```

`scripts/publication.ts` calculates statistics, serializes the dashboard and splits it into UTF-8-safe chunks of at most 100,000 bytes by default. The content-derived version includes source hash, payload hash, schema version and batch configuration. Staging creates missing documents and rejects different existing content. Activation verifies the publication and checks the expected old version.

`src/dashboard/repository.ts` checks verified Google identity before reading, pins one version per load, validates the year, bounds chunk count to 1–128, verifies SHA-256 and parses the dashboard schema. Hashes detect corruption; source truth still depends on review and trusted access.

Concurrent requests share a user/year promise. Up to six dashboard entries remain in memory. A server manifest check precedes reuse; a listener watches the small pointer instead of repeatedly downloading chunks. No explicit persistent offline dataset cache is configured. Statistics reads stay independent of API availability and avoid repeated browser aggregate computation.

### Company browse grouping

Statistics, global search and Company Procedures group Oracle and Oracle Financial Services Software into one browse page. The placement announcements and published experiences retain their separate employer names and identifiers. The contribution editor still uses the individual employer records.

The featured hiring cards use approved logos from the existing published experience summary, including for companies added through moderation.

## Experience lifecycle

```mermaid
flowchart TD
  Draft[Private versioned draft] -->|Submit| Revision[Immutable revision]
  Revision --> Pending[Pending review]
  Pending -->|Admin approval| Published[Published snapshot]
  Pending -->|Changes requested or rejected| Edit[Owner edits draft]
  Edit --> Revision
  Pending -->|Owner withdraws| Draft
  Published -->|Owner hides or admin unpublishes| Offline[Offline post]
  Published -->|New approved revision| Published
```

The authoring surface uses Tiptap/ProseMirror with a restricted document schema. Formatting is rendered live; the Markdown bridge reads existing drafts and serializes edits into the existing `body` field. HTML is not stored, and publication still uses the Markdown reader. Editor extensions include headings, lists, code, quotes, links and tables for compatibility with saved content. The editor loads only when a writer opens the document. Its Markdown bridge is currently upstream beta; browser regression tests cover formatting, tables, links, undo and input limits.

Draft saves compare `expectedVersion` transactionally. Submission freezes a revision and writes status, moderation event and private notification atomically. Approval copies that revision into `procedurePosts`; later draft edits do not silently change the public snapshot. Rejection/change requests require feedback. Votes update per-user state and aggregate counts in one transaction; self-voting is denied.

### Company invitation flow

```mermaid
sequenceDiagram
  participant S as Signed-in sender
  participant I as Invitation helper
  participant A as Invited alum
  participant App as Application
  S->>I: Invite an alum for a company
  I-->>S: Short company-specific message and public URL
  S-->>A: Share message and link
  A->>App: Open company contribution URL
  App-->>A: Invitation context and Google sign-in
  A->>App: Authenticate
  App->>App: Restore destination and verify company in directory
  App-->>A: Prefilled company, recorded context and writing document
```

`experience-invitation.ts` builds a canonical company URL without a private draft ID or access token. `InviteWriter` passes message and URL to native sharing, copies both as plain text when native sharing is absent, and exposes a selectable fallback when copying fails. Cancelling native sharing does not create a draft or report a successful send. Sign-in and normal submission review remain required; the URL conveys context, not authority.

Author deletion removes public access and leaves a tombstone to stop stale autosave from recreating writing. Revision/post/discussion/report cleanup follows outside the transaction and can be retried. This is not a complete account-erasure or backup-purge mechanism.

## Refresh, jobs and failures

Community reads coalesce pending requests by user/action/payload; preserved page windows are bounded in memory. `useBackgroundSync` runs while visible and online, reacts to focus/connectivity/data-change events, prevents overlap and backs off after failure up to ten minutes. Review queues require explicit refresh to avoid silently replacing a case while an administrator acts.

The shared notification provider refreshes the summary, caches inbox pages and invalidates other tabs through BroadcastChannel/storage events. The bell uses a five-item desktop preview and opens the inbox on phones. Bulk-read UI changes are optimistic: the provider records local read state and can suppress a returning unread count for up to five minutes; a failed server sync logs a warning while retaining local state. This is not proof that every server record is read. The current bulk-read handler scans at most 500 unread records without cursor continuation; see [API limits](api-reference.md#notification-actions) and [maintainer decisions](maintainer-decisions.md).

Admin jobs are client-driven bounded steps with checkpoints and leases, not autonomous workers. Imports stage privately before a separate publish action; repairs use reviewed aliases, backups and guarded recovery. See [admin operations](admin-workspace-implementation.md).

Session/load timeouts, retry feedback and a React recovery boundary handle browser failures. The HTTP adapter maps domain errors to JSON statuses and suppresses unknown exception details. Sampled private failure telemetry does not provide infrastructure monitoring.

These decisions follow the implementation. Broader product rationale and production status need maintainer confirmation. The legacy HTML and dated design reports are historical evidence, not additional running services. See [metric policies](data-dictionary.md).

## Social share previews

The homepage and placement overview links use the main Placd artwork. The Share button on company pages and Company Procedures produce URLs under `/share/card` because social crawlers fetch the path and query without the app's hash route. The share response delivers Open Graph and Twitter metadata in HTML, then opens the corresponding hash route in a browser. The normal app sign-in flow still applies. Invite an alum shares one link with a company-branded invitation preview and opens the contribution editor with the company selected.

The image function renders a 1200 × 630 PNG on demand. Company cards use the batch, company name and bundled logo on its configured background, with initials when a bundled logo is unavailable. Company Procedures uses its own alumni-experiences design. Neither the share page nor the image includes candidate records. Share URLs are excluded from indexing.

## Opportunities

The signed-in Opportunities board is curated by Placd admins. Students browse internships and jobs and follow external links to apply. Account onboarding for employers and application processing are outside this workflow.

- **Admin → Opportunities** provides a copyable extraction prompt, imports the pasted JSON into structured fields, validates it and previews it before saving a draft. A separate Publish action makes the draft visible. Use Archive to remove a published listing from the board. Restore an archived listing after checking its dates and links. Only unpublished drafts can be permanently deleted.
- Required fields are `company`, `title`, `kind` (Internship or Job), and `applyUrl`. Include `requirements` as a list of bullet points and `graduationYears`, `term`, `location`, `workMode`, `duration`, `starts`, `compensation`, `sourcePostedOn`, and `deadline` only when supported by the source. Use `YYYY-MM-DD` for dates and preserve missing information by omitting the field. `logoKey` can reuse a bundled company logo. Admins can also upload a logo or import a direct HTTPS PNG, JPEG, or WebP URL where the image host allows browser downloads. Both paths save a compressed WebP. The source URL and role description are optional.
- A deadline is inclusive through the end of the date in IST. Expired listings disappear from student results. Needs recheck surfaces expired listings and undated listings that have gone seven days without an update. Admin filters apply to the loaded page. The preview flags duplicate URLs and company/title pairs on that page.
- The board reads saved listings from the configured backend, including in local development.
- Internships and Jobs have separate routes. Filters apply to loaded listings, and Load more includes older results. Internship recommendations use the same tags as the filter: semester-length postings such as six-month internships suggest final year, summer and winter suggest third year, and explicitly unpaid internships without one of those terms suggest first or second year. Employer eligibility remains in the detail view. Work mode and closing-soon filters are available on both routes.
- Internship tags appear on the detail page. Job previews show compensation when provided. The detail view displays the Placd publication date, original posting date when known, and application deadline separately. The student API excludes source URLs and includes the application URL only on the detail endpoint. The homepage surfaces the latest listing on its first feed page.
- The existing trusted API lists up to 30 documents per request. The server filters expired listings, so a page can have fewer than 30 results. Drafts and archives are excluded from the student feed. Writes check current admin access and use version-checked transactions with audit entries. The default Firestore rule denies direct access to the collection.
- GA4 receives `opportunity_apply_click` with the listing ID and opportunity type. Register these parameters as event-scoped dimensions to report by listing in GA4. These events count outbound clicks. No application or email notification is created.
