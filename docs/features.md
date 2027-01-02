# Features and routes

[Documentation index](README.md) · [Authentication](authentication.md)

## Statistics

Visible choices are 2025, 2026 and the ongoing 2027 season. Dashboards provide overview, company list/detail, branch views, candidate search, timeline, insights and exploration. Source notes and identities accompany records. Available 2025, 2026 and 2027 LinkedIn profiles come from committed sources/mappings, not a live profile search.

| Batch | Committed coverage and interpretation |
| --- | --- |
| 2025 | 360 official report selections, 323 distinct students; email-enriched dates/roles; no registration denominator; overall CTC selection-weighted |
| 2026 | 100 announcements, 311 selections, 299 distinct students, 82 companies; B.Tech registration base 524; overall CTC announcement-weighted |
| 2027 | 36 announcements, 173 selections/distinct roll numbers, 31 companies in the reviewed dataset; ongoing, results through 26 November 2026; no denominator |

Counts describe source coverage, not current college-wide outcomes. 2027's LIVE label means an ongoing source season, not automatic ingestion. Unknown/mixed CTC is excluded from numeric aggregates; unknown dates are excluded from timelines. See the [dictionary](data-dictionary.md).

**Top recruiter** shows the company with the most recorded selections in the batch.

Companies are sorted by latest result first by default, with undated results last. On desktop, the Companies table shows a sorting tip on the first visit in a browser. Company maxima include reviewed mixed-package bands, including KPMG in 2026 and TCS, KPMG and Deloitte India in 2027. The editor labels company-wide maxima when a band cannot be assigned to a role. Each column heading sorts in both directions. On phones, Company type and Salary range sit side by side above a Sort by dropdown with the same columns and directions. At tablet and split-screen widths, the headings wrap above rows with full-width company names and labeled details. In-page return links name their destination. Company details lead to the company list, statistics sections lead to their batch overview, and All batches opens Home. The mobile statistics menu also links directly to All batches. The Statistics chevron gives up to three brief hops while the menu is closed and stays still with reduced motion enabled. On phones, the selection highlight stretches between Statistics, Experiences and Account. With reduced motion enabled, it switches immediately. The 2025 and 2027 overview grids omit registration and placement rate because the sources lack registration totals.

## Community and administration

Contributors choose a recruiter, write in a live formatted document, select attribution and save private drafts. Submission needs a directory company or a company proposal, recruitment route, graduation batch year, role and at least 60 meaningful body characters beyond headings/comments. Feedback supports revision/resubmission. Readers filter approved experiences, like, bookmark and report content. Bookmarks can indicate unavailable or updated posts. Existing upvotes count as likes, and the button can remove a like. The heart burst and count motion respect reduced-motion preferences. The existing helpful sort continues to use the published ranking score. Draft, notification preference, and admin saves use a brief lock animation to confirm the outcome. With reduced motion enabled, the icons and status messages communicate the outcome without animation.

Contributors choose On campus or Off campus before submitting. The choice is retained in private drafts, submitted revisions and approved posts; old untagged experiences remain unspecified rather than receiving an inferred route.

Anonymous attribution changes the displayed author name; ownership remains visible to the service and administrators. Owners can withdraw, hide or delete with version checks. Administrators review immutable revisions, unpublish exact revisions, resolve reports, manage accounts, inspect bounded analytics and run staged import/quality/repair jobs.

Notifications are in-app only, with categories, read/archive state, private outcomes and versioned preferences. Follows are opt-in; the settings picker offers 2025/2026 batches, while the API also accepts 2027. Discovery happens during requests, without email, push or a scheduled worker. Cleanup targets read following/statistics updates older than 90 days in bounded batches, not all history.

The desktop bell opens a preview of up to five notifications; on phones it opens the inbox. Activating the bell or opening its desktop preview also requests marking notifications read. The inbox tracks opened, visible items separately and offers explicit bulk read/archive controls. Bulk read currently scans at most 500 unread records; it does not implement cursor continuation. See [API behavior](api-reference.md#notification-actions) and the [known verification gap](maintainer-decisions.md#current-checkout-review-16-november-2026).

## Routes

The experience editor supplements directory batch years with reviewed years for the same company key. It shows placement details for the chosen graduation year when available, otherwise for the latest recorded batch.

Company Procedures includes an admin-curated ongoing/upcoming company section for the Class of 2027, also previewed on Home. Administrators manage it under **Hiring**. The separate public support page offers an optional UPI contribution and sponsorship contact. See [Hiring focus and support](hiring-and-support.md) for metadata, authority and payment boundaries.

Routes use URL hashes. Bare statistics routes default to 2026.

| Hash | Behavior |
| --- | --- |
| `#landing`, `#login` | Public sign-in presentation; signed-in visitors go Home |
| `#home` | Visible years and community entry |
| `#statistics` | Selected-batch shortcut or year chooser |
| `#2025/overview`, `#2026/overview` | Batch dashboards; other page names: `companies`, `company/<key>`, `branches`, `candidates`, `timeline`, `insights`, `explore` |
| `#2027/overview` | Ongoing 2027 statistics; available from batch selection |
| `#procedures` | Company/experience browsing |
| `#admin/hiring` | Administrator-only hiring-focus management |
| `#support` | Public voluntary support page with the maintainer's UPI QR and sponsorship contact |
| `#procedures/<postId>` | Experience reader |
| `#procedures/contribute?draft=<id>` | New editor or owner's draft |
| `#procedures/contributions` | Contributor workspace; legacy `#contributions` redirects here |
| `#procedures/company?company=<key>` | Company-specific experience collection and contribution/invitation controls |
| `#procedures/contribute?company=<key>&name=<name>` | Company invitation; public context before sign-in, then the prefilled editor |
| `#procedures/notifications`, `#procedures/notifications?preferences=1`, `#procedures/saved` | Private inbox, notification preferences and bookmarks |
| `#about`, `#about/<section>` | Public story, contacts, sources, privacy and legal notes |
| `#account` | Account/profile workspace |
| `#admin`, `#admin/procedures` | Overview/moderation; further sections: users, data, analytics, operations |
| `#alumni` | Redirects to statistics; contact directory unavailable |

Protected deep links retain their destination during sign-in. Route guards control presentation; rules and backend checks enforce access independently.

## Unavailable and bounded behavior

- **New questions and replies are disabled.** `ask` and `answer` fail before retained implementation branches. Legacy read/report/moderation paths remain.
- No automatic email/PDF ingestion, employer verification, accepted-offer tracking or candidate-specific inference for mixed CTC.
- No attachment upload in the experience form. Markdown images become text placeholders; raw HTML is skipped.
- No alumni directory, email/push notifications, autonomous worker queue or complete infrastructure monitoring.
- Historical visual test reports are evidence, not guarantees for every device.

### Dashboard browsing

Company and candidate tables show 25 rows per page; changing a filter resets the page. The current page is kept in the URL (`?page=N`) and in session storage, so browser Back/Forward and the company-detail back link return to the same page instead of page one. Admin user and audit cursor pages are likewise retained for the current browser session. Company CTC rankings use one row per employer and its highest known package, while source announcements remain separate. Recent results are collapsed until opened. Methodology and coverage notes are available at the bottom under **Data sources & limitations**. The panel closes when navigating to another page, moving focus or clicking outside it, or scrolling it out of view.

The public landing preview highlights JPMC, ION and EDRA Labs for 2026, and Browserstack, JPMC and Eventstrat Labs for 2025. Unknown roles stay unprovided. Campus labels use the source report where present; Google's off-campus display label follows maintainer clarification. This does not alter source records or historical totals.

The 3D hero uses JPMC, Barclays, Deloitte, Oracle and Capgemini, independently of the package previews. Company lists omit campus tags; opened company details retain the route labels.

### Developer note and community companies

The public `#about` page contains the project story, source limitations, privacy practices, use boundaries and the developers’ existing GitHub profiles. Section routes include `#about/privacy`, `#about/contact` and `#about/feedback`. The feedback section invites bug reports, feature requests, general impressions, casual conversation and advertising or business enquiries through the shared developer email and the repository issue templates. The story, developer email contacts, GitHub profiles and repository link appear before source and privacy information. A floating return link stays available throughout the page. A fixed retention policy remains a maintainer decision.

All graduation years accepted by the schema, including 2027, can contribute. In the editor, search for a company and use **Add “[name]”** if it is missing. Company creation is authenticated, rate-limited and idempotent for normalized identities. New companies carry no official placement years. The normal private-draft, submission and administrator-review process still applies.

### Writing and alumni invitations

On Company Procedures, **Share an experience** opens the editor and uses a recurring shine when reduced motion is off. The secondary **Share** button copies the page link.

Users can use **Invite an alum** on a company’s experience page or placement-detail page (when no experiences are yet listed) to share a link to `#procedures/contribute?company=KEY&name=DISPLAY_NAME`. The public invitation explains the request before Google sign-in; the same destination is retained after authentication. The editor verifies the company against its signed-in directory. Invitation links do not include draft IDs. Native sharing includes a short request naming the selected company and its invitation link. Clipboard copying includes the message and link together, ready to paste. If sharing or clipboard access is unavailable, the complete invitation appears in a selectable text area.

The writer opens a focused document with automatic saving, live bold/italic, headings, lists, code, quotes, links, undo/redo and a reader preview. Formatting applies to selected text without exposing Markdown markers; bodies remain Markdown in storage for existing readers and drafts.

Company search accepts reviewed aliases and shows one employer with its recorded batches. After selection, the editor shows a logo, all recorded roles, and the highest documented CTC for the matching graduation batch. If that batch is unavailable, it labels the latest recorded batch instead. When multiple roles are recorded, the editor shows a CTC beside each role with a documented amount. A single recorded role is preselected, and writers can enter a custom role when needed. Employer-level CTC is labelled separately from role-specific CTC.

Company selection is collapsed when prefilled; recruitment route, graduation batch year and role are required above the writing area. The optional title stays on the document. **Optional details** contains the interview year, rounds, attribution settings and the outcome for directory company experiences. An unspecified interview year remains null; coverage and outcome remain `Not specified`. Old dated experiences still work. Device recovery copies are scoped by user and invited company to keep separate invitations from mixing writing. Publication still requires administrator approval.

If a company is missing, search for its name and choose **Add**. The form asks whether the role was full-time or an internship and whether you were selected. If you know the amount advertised or discussed, you can share the monthly internship stipend in rupees or annual full-time CTC in lakh rupees for any selection outcome. Self-reported compensation can appear on the approved experience. Admin approval publishes the experience and adds the company if it is still missing. In **Experience reviews**, admins can add an optional PNG, JPEG or WebP logo under 2 MB during approval or update it afterward. See [community company details](community-company-details.md).

The footer submit button shows a thin progress line during a hold. Release early to cancel, or hold Space or Enter when the button has keyboard focus. With reduced motion enabled, the line shows a steady pressed state during the hold.

**Clear** resets blog text, title, interview year, summary, coverage, rounds and public attribution. Clearing also resets the outcome for directory companies. A proposed company keeps its recorded outcome. Company, recruitment route, graduation batch and role stay selected. On desktop, the footer has one action, **Hold to submit for review**. The top Back link opens a dialog with **Save draft and leave**, **Leave without saving** and **Keep writing**. On phones, the footer also offers **Save & close** and **Cancel & back**. Discarding ends this editing session: a new autosaved draft is removed, or an existing draft is restored to its opening contents. It waits for in-flight saves and checks versions before cleanup, retains newer changes from other tabs, and leaves published experiences intact. Cancellation also removes this draft’s device recovery copies. If cleanup fails, the editor stays open with an error.

Invitation controls currently render for signed-in users. The generated contribution link is a public entry point for an invited author and contains no draft identifier or access token. It preserves company context through sign-in; it does not grant an administrator role, bypass review or restrict who can contribute. An earlier admin-only description did not match the current component; the intended invitation-tool audience remains a [maintainer decision](maintainer-decisions.md).

The company directory describes its published experience counts as “shared so far” and acknowledges the alumni time behind the collection. The editor currently includes a temporary **Beta** note requesting discretion during the early rollout and thanking contributors. This is informational copy, not an additional access restriction; remove it when the wider launch begins.

The About page keeps its personal introduction separate from numbered legal notices, with primary statutory references and explicit limits on consent, repository visibility, deletion and liability. See [legal notice review](legal-notice-review.md) for the dated source review and unresolved operational/legal decisions. The 2027 status uses an unboxed Live label with a gently breathing green bar with a small traveling highlight, disabled for reduced motion; it identifies the ongoing season rather than a real-time feed. The live batch card shows the latest included email date from the active publication when available. The 2027 company pages show matched profiles and a placeholder for students without a supplied link.

Community company profiles can show maintainer-supplied CTC independently of placement history. Unknown roles stay unspecified; uncertain figures carry an **Estimated** label. See [community company details](community-company-details.md) for the four additional listings and guarded configuration workflow. The writer's **Optional details** summary uses an accented card, icon and visible context hint on phones, with native keyboard expansion. Footer branding is plain text; the About link and other navigation links retain real destinations and normal browser hover previews.
