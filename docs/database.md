# Database and data models

[Documentation index](README.md) · [Architecture](architecture.md) · [Data dictionary](data-dictionary.md)

The company catalog also supports optional admin-owned `hiring` metadata for the Class of 2027. It is separate from placement publications and historical `years`; see [Hiring focus and support](hiring-and-support.md#data-and-api) for the schema, defaults and concurrency rules.

Cloud Firestore is the runtime database. There is no implemented SQL schema, MongoDB service or ORM migration system. Firebase Auth is the identity store. Storage is unused and denied by [storage.rules](../storage.rules). Local ignored files/directories are not evidence of another supported backend.

## Compact company directory

[`companyDirectory/current`](../shared/company-directory.ts) stores `{schemaVersion:1,updatedAt,companies:[{key,name,years,profile?,hiring?}]}`. Only verified Google accounts passing suspension/revocation rules may get it. Collection listing and all browser writes are denied. It contains no student identities, drafts, creator IDs or creation audit records. Source company records remain authoritative for write validation and are retained for backward compatibility.

The catalog is limited to 2,000 projected entries and 750,000 UTF-8 JSON bytes, below Firestore's document-size limit with headroom. Exceeding the limit aborts the coupled mutation; do not truncate entries. Plan sharding before approaching the limit. Each fresh directory subscription now reads one projection document rather than one document per company, excluding rule-dependent reads and subsequent updates. Other application queries still consume quota; this does not guarantee Spark capacity.

Company creation, admin hiring changes, admin alias repair and the current profile/reviewed-alias maintenance commands update the existing publication in their transactions. Missing publications are not initialized partially by those actions. The company seed command rebuilds it after its merge. Legacy raw catalog scripts or external Admin SDK changes require an explicit rebuild afterward; avoid using them during launch.

**Staged release:** deploy the added Firestore read rule first, deploy the updated API/client, then initialize the directory. These are separate production actions requiring maintainer authorization. Updated clients tolerate a missing publication or old rules by using the legacy catalog; malformed projections and quota failures surface errors instead of creating a read storm. Never publish first while older API instances still handle company mutations, since those instances cannot maintain the projection.

Preview without writes (still reads the source catalog):

```sh
npx tsx scripts/publish-company-directory.ts --project YOUR_PROJECT_ID --allow-production --cli-auth
```

After reviewing the target/count/size, add `--apply` to publish transactionally. For isolated testing, use `--emulator` instead of the production flags. The command prints counts and byte size only, not catalog contents. It cannot overcome an exhausted read quota; wait for reset or obtain approved billing capacity. Verify company search, new-company creation and a live hiring change after rollout. If rolling back the API, remove the compact document before allowing further old-writer mutations so clients return to the legacy path; a later rebuild restores the projection. Do not alter placement publications for this feature.

## Placement publication schema

```mermaid
flowchart TD
  M[Batch manifest: year and activeVersion] --> V[Version metadata: hashes and chunkCount]
  V --> C[Ordered views: chunk-0000 onward]
  I[Private import metadata] --> A[Source announcements by placement_id]
  I -. sourceHash and version .-> V
```

| Firestore path | Shape and access |
| --- | --- |
| `batches/{year}` | `{year,activeVersion,publishedAt}`; signed-in Google get only, no list/write |
| `batches/{year}/versions/{hash}` | `{schemaVersion:1,sourceHash,payloadHash,chunkCount}`; only active version readable |
| `batches/{year}/versions/{hash}/views/chunk-0000` | `{payload:string}`; ordered JSON fragments, only active version readable |
| `imports/{year}-{hash}` | Private source hash, metadata, batch config, record count |
| `imports/{year}-{hash}/announcements/{placement_id}` | `{record}` preserving source announcement; server-only |

The version key is a SHA-256 digest of the publication definition. It is not a timestamp or sequential migration ID. Chunks concatenate into `{metadata, statistics}`; `statistics` includes batch policy, summary, companies, branches, candidates, roles, types, months, histogram and timeline. [Publication schemas](../shared/publication.ts) define exact fields and nullable numbers.

Source JSON follows [shared/dataset.ts](../shared/dataset.ts): metadata plus placement announcements containing company, result date, compensation, roles, hiring, candidates, source and notes. Candidate records contain name, roll number, branch and role. Duplicate announcement IDs fail schema validation. Unknown values stay nullable; dates use calendar `YYYY-MM-DD` strings. Most domain timestamps elsewhere are epoch milliseconds; account token revocation comparisons use epoch seconds.

## Community collections

| Path | Relationships and browser read boundary |
| --- | --- |
| `users/{uid}` | Owner profile; direct writes limited to displayName ≤100 characters |
| `procedureCompanies/{companyKey}` | Company directory and recorded years; signed-in reads; aliases resolved through reviewed mappings. User-added entries have `source:community`, `years:[]`, and no public creator UID. Optional maintainer-supplied `profile` contains local logo metadata and may include listing roles and an annual INR CTC range, separate from batch statistics; see [community company details](community-company-details.md). |
| `procedureCompanyCreations/{companyKey}` | Server-only creator UID and creation time; direct browser reads/writes are denied. |
| `procedureSubmissions/{id}` | Owner UID, mutable draft, draftVersion, revision, status, feedback and publication flags; owner/admin reads |
| `procedureSubmissions/{id}/revisions/{revision}` | Immutable submitted writing plus attribution/company snapshot; owner/admin reads |
| `procedurePosts/{id}` | Approved revision snapshot, publication state/time and vote totals; published posts readable to Google users, unpublished to admins |
| `procedurePosts/{id}/votes/{uid}` | Per-user -1/+1 vote; zero removes record; voter/admin can read while post published |
| `procedurePreferences/{uid}` | Saved contribution defaults; owner get |
| `procedureBookmarks/{uid}/items/{postId}` | Saved title/company/revision/time; owner reads |
| `procedureModeration/{eventId}` | Submission/revision actions and feedback; admin reads; owner timeline is redacted through API |
| `procedureQuestions/{id}` | Retained discussions/answers; direct admin reads only; API filters legacy content |
| `procedureReports/{id}` | Private reporter/target/reason/resolution; direct admin reads; reporter outcome through API |
| `procedureNotifications/{uid}/items/{id}` | Private normalized event, category, entity, timestamp and read/archive state; owner reads |
| `notificationSettings/{uid}` | Versioned discovery/follow preferences; owner get |
| `notificationSettings/{uid}/baselines/{id}` | Private follow-discovery baseline |
| `procedureLimits/{uid}-{action}` | Server-owned transaction throttle timestamps |

Community mutations go through the trusted API; rules deny browser writes. Anonymous attribution is a display choice, not removal of `authorUid`. Firestore rules are not filters: post queries must constrain `published == true`, and owner submission queries must constrain owner UID unless authorized as admin.

## Administrative state

| Path | Purpose |
| --- | --- |
| `accountAccess/{uid}` | Suspended state, revokedBefore and optimistic access version; checked by rules and API |
| `adminJobs/{id}` | Type, state, progress, cursor, lease, source/version/preview and audit references |
| Job subcollections `uploads`, `issues`, `names`, `backups`, `recovered` | Immutable import chunks, quality findings, duplicate-name lookup, repair backups and recovery markers |
| `adminAudit/{id}` | Actor, action, target, reason, outcome, timestamp and summary |
| `adminUserActions/{requestId}` | Account-operation deduplication and audit reference |
| `adminLocks/user-access` | Short-lived account-change serialization lock |
| `adminTelemetry/{hash}` | Bounded-key sampled service failure record, not raw server logs |

All administrative collections are private to Admin SDK services; an admin custom claim does not grant arbitrary direct browser reads/writes.

## Publication, corrections and recovery

There are no numbered database migrations. Trusted scripts and jobs stage deterministic records, reconcile them and activate a small pointer. New source data produces a new version; do not edit active chunks in place. CLI `--expected-version` and admin publication compare the old active pointer before replacing it. Inactive versions remain server-readable and browser-private. Admin rollback verifies the previous snapshot and refuses if a newer version is active.

Company identity repair is separate from statistical publication. Only aliases in `shared/company-identity.ts` are automatically repairable. Backups precede mutations; recovery checks current fields to avoid overwriting later edits. Immutable revisions and raw placement imports retain source identity. Author deletion leaves a submission tombstone and performs bounded cleanup paths; it does not promise deletion from all audits, notifications or external backups.

## Indexes and capacity

[firestore.indexes.json](../firestore.indexes.json) is the checked-in composite-index source. Deploy it before new query shapes and wait until indexes are ready. Query ordering and filters must match indexes; do not guess an index from an old guide. Emulator success alone does not prove production indexes are deployed.

Publication supports at most 5,000 announcements, ≤100,000-byte metadata and ≤700,000-byte individual source records, and 1–128 dashboard chunks. Admin UI import size is bounded at 4.5MB with up to 100 immutable upload chunks of 50,000 UTF-8 bytes each. Analytics caps each sampled source at 5,000 rows. These application limits do not replace service quotas or billing controls.
