# Creator Membership Platform — High-Level Design (HLD)

*Version 1.0 · Basis: SRS Version 1.0 · Date: 3 December 2026 · Status: architecture proposal for review; provider, hosting and legal choices remain open*

## 1. Purpose and scope

This HLD translates SRS v1.0 into system boundaries, major components, data ownership rules, key flows, and a deployment and scaling approach. It covers the visitor mobile app, the creator and admin web dashboards, the custom backend, data stores, and external services.

It does not define database schemas, endpoint payloads, detailed state machines, permission matrices, screen layouts or algorithms. Those belong in the LLD.

## 2. Actors and product surfaces

| Actor | Surface | Main responsibilities |
| --- | --- | --- |
| Anonymous visitor | React Native + Expo mobile app | Browse creators, public profiles, offers, service listings and blurred previews. Sign-in is required to follow, message, purchase, book or access restricted content. |
| Signed-in visitor | Mobile app | Follow, buy memberships and credits through web checkout, view entitled content, use services, message, manage preferences. |
| Creator | Responsive web creator dashboard; mobile Creator mode (quick actions) in a later wave | Manage profile, posts, membership plan, services, schedule, requests, messages and basic performance. Creator is an optional profile on a normal user account. |
| Admin | Restricted responsive web admin dashboard | Review reports, act on accounts and content, handle payment exceptions, chargebacks and disputes, read audit history. Separate identity with MFA. |
| Member | A status of a signed-in visitor for one creator | Active membership entitlement for that creator's members-only content. Not a separate role. |

All three surfaces use one backend and one authorization boundary. Permissions are derived server-side from current account status, creator profile status, admin identity and per-creator entitlements, never from a role claim supplied by a client.

## 3. Goals, constraints and key architecture decisions

### 3.1 Goals and constraints

- Keep the mobile experience responsive on mobile networks.
- Keep paid content inaccessible unless the backend confirms entitlement.
- Keep credit accounting, membership state and payouts auditable and consistent under retries and failures.
- Separate media transfer, real-time communication and background work from interactive API requests.
- Start with a modular monolith and managed services; extract services only when measured need justifies it.
- Launch in one cloud region; design so more regions can be added later.
- The product is adult-oriented with web card checkout. Launch is gated on region-specific legal review, payment provider acceptance, age and identity verification, and app-store policy confirmation. This HLD treats these as release gates, not resolved compliance conclusions.
- Wave 2 real-time capacity: consultations up to 60 minutes; live events up to 500 concurrent viewers and 2 hours.

### 3.2 Key architecture decisions

| ID | Decision | Status |
| --- | --- | --- |
| AD-01 | Modular monolith (API + worker processes from one codebase), PostgreSQL as the single system of record. | Recommended |
| AD-02 | **Durable jobs live in PostgreSQL.** Anything that affects money or access (entitlement expiry, hold release, refund timeouts, referral hold release, payout runs) is persisted in PostgreSQL via a transactional outbox and a scheduled-jobs table. Redis is used only for cache, rate limiting and ephemeral state, and may be wiped without losing correctness. | Recommended |
| AD-03 | **Recurring billing ownership.** Preferred: the payment provider owns the subscription schedule and the backend owns the entitlement state machine, driven by verified webhooks. Fallback if the chosen provider lacks suitable recurring support: the platform schedules renewal charges on a tokenized payment method from its own scheduler. Either way the 3-day grace period and expiry are enforced by the backend. | Open; decided at PSP selection |
| AD-04 | **Chargebacks are first-class.** Card disputes reach the ledger as events with defined reversal behavior, and creator earnings are subject to a payout hold period (Section 6.5). | Recommended |
| AD-05 | Real-time is split into three capabilities behind separate adapters: chat, 1:1 audio/video calls, and live broadcast. A backend session-metering component is authoritative for billable sessions. | Recommended |
| AD-06 | The media pipeline has a pluggable safety-scan stage so automated detection of illegal content can be enabled per legal requirements without redesign. | Recommended |
| AD-07 | Web card checkout for all purchases; no in-app purchase at launch. If app-store approval cannot be obtained, fall back to a web app or alternative distribution on the same backend. | Gate |

## 4. Recommended technology

The SRS confirms React Native + Expo, a custom backend and responsive web dashboards. Everything else below is a recommendation pending approval.

| Area | Recommendation | Notes |
| --- | --- | --- |
| Mobile app | React Native + Expo + TypeScript | Confirmed by SRS. |
| Dashboards | React + TypeScript web app (creator and admin as separate builds or route groups) | Shares types and API client with the mobile app. |
| Backend | Node.js + TypeScript, NestJS on Express, modular monolith | Framework recommended, not approved. |
| Data access | Prisma over PostgreSQL | Migrations, typed queries; raw SQL for ledger-critical queries where needed. |
| API | Versioned REST with OpenAPI | Exact contract is LLD. |
| Primary database | Managed PostgreSQL | Source of truth: accounts, memberships, entitlements, posts, orders, ledger, audit, outbox. |
| Cache | Managed Redis | Disposable: cache, rate limits, presence. |
| Job execution | Postgres-backed queue and scheduler (for critical jobs); optional Redis queue for non-critical work | Per AD-02. |
| Search and Nearby | PostgreSQL full-text search and indexed city/region columns | Sufficient at launch scale. Precise GPS is never stored, so geospatial extensions are not required. |
| Media | Private object storage + CDN | Protected originals private; previews and variants separate. |
| Payments and payouts | Provider adapters for card checkout, recurring billing, disputes and payouts | Provider open (O-02). |
| Verification | External age, identity/liveness and payout KYC providers behind an adapter | Provider open (O-05). |
| Real-time | Providers behind three adapters: chat, 1:1 calls, live broadcast | Provider open (O-05). |
| Operations | Managed deployment, centralized logs, metrics, traces, alerts, error reporting | Section 11. |

## 5. System context

The diagram below shows the three surfaces, the API edge, the backend, data stores and external services. Admin traffic enters through a separate ingress. Payment, verification and real-time providers call back into the backend through verified webhooks.

&#91;embedded content: system context · 3 surfaces, 1 backend, 3 stores, 4 providers\]

Visitor and creator traffic enters through the API edge, admin traffic through a separate ingress. The backend reaches providers through adapters and receives their results through verified webhooks.

## 6. Major components

### 6.1 Client applications

**Visitor mobile app.** Expo app for anonymous browsing, signed-in activity, memberships, content viewing, credits, services, notifications and settings. Membership and credit checkout hands off to the approved web checkout. The app never decides entitlement; it renders what the backend returns. Cached data is display-only and never grants access.

**Creator dashboard.** Responsive web surface for profile and creator onboarding, membership plan, posts and uploads, service listings and prices, schedule, requests, messages, earnings and basic performance. Mobile Creator mode (upload a post, reply to messages, quote a request) is a later P1 feature and does not replace the dashboard.

**Admin dashboard.** Separate restricted web surface for account and creator inspection, report-driven moderation, content restrictions, payment and credit exceptions, chargebacks, disputes and audit history. It is served through a separate ingress with MFA, IP allowlist or VPN access, its own rate limits and a separate session store.

### 6.2 Backend API and domain modules

One deployable modular monolith. Interactive requests run in the API processes; scheduled and retryable work runs in worker processes from the same codebase, scaled separately.

| Module | Responsibility |
| --- | --- |
| Identity and access | Accounts, 18+ confirmation, creator capability, admin identities, sessions, authorization checks. |
| Membership and entitlement | Plans, subscription state, grace and expiry, per-creator entitlements. |
| Content and media | Posts, access levels, upload lifecycle, preview generation, authorized delivery. |
| Ledger and payments | Credit packs, top-ups, holds, spends, refunds, promo credits, creator earnings, fees, chargebacks, payouts. |
| Services and orders | Messaging offers, consultations, live events, custom requests, offline-meet requests; booking and order state. |
| Session metering | Authoritative record of billable real-time sessions and per-minute debits. |
| Discovery and social | Search, Nearby, follows, activity feed, recommendations, referrals. |
| Notifications | In-app activity items, push, scheduled reminders, live alerts. |
| Trust and safety | Reports, blocks, moderation queues, content restrictions, appeals, verification status, feature and region flags. |
| Admin and audit | Privileged actions, permission checks, immutable audit history. |

### 6.3 Data and consistency

PostgreSQL is the system of record for accounts, creator capability, memberships, entitlements, content metadata, orders and bookings, the credit ledger, creator earnings, referrals, reports, admin audit, the outbox and scheduled jobs. Redis may be rebuilt from PostgreSQL at any time.

Consistency rules:

1. **Transactional outbox.** A state change and the event it implies (for example entitlement granted, hold created, report filed) are written in one database transaction. A relay delivers outbox events to workers and external callers.
2. **Scheduled jobs table.** Time-based obligations (grace expiry, 72-hour approval windows, 48-hour reply timeouts, referral and payout holds, monthly payouts, reminders) are rows in PostgreSQL with a due time. A sweeper claims due rows and re-runs missed ones after any outage.
3. **Idempotency everywhere money or access changes.** Inbound webhooks are deduplicated by provider event ID in a processed-events table. Every ledger entry carries a unique idempotency key tied to its originating purchase, order, session, referral or adjustment. Workers are written so that re-running a job cannot duplicate entitlements, ledger entries, rewards or notifications.
4. **Backend confirms, never the client.** A client success screen is never evidence of payment.

### 6.4 Media and the safety-scan pipeline

Originals are uploaded directly from the client to private object storage using short-lived upload grants; the API does not proxy large files. A worker pipeline then runs these stages in order:

1. Validate type, size and duration against SRS limits (photo up to 10 MB; video up to 10 minutes and 500 MB; up to 10 items per post).
2. **Safety scan (pluggable).** A stage that can call an automated detection service for illegal content and hold the asset for review on a match. It can be disabled at launch if the region does not require it, and enabled later without changing the rest of the pipeline. See O-09.
3. Generate the blurred preview and delivery variants (transcoding for video).
4. Mark the asset ready and report processing state to the creator.

The preview is a distinct asset and must not reveal the original. For members-only content the API checks current entitlement and then issues short-lived delivery access; without entitlement the response contains only approved preview and offer information.

### 6.5 Payments, credit ledger and chargebacks

The payment provider handles web card checkout, subscription events (per AD-03), disputes and payouts. The backend verifies provider callbacks server-to-server and reconciles them before granting a membership or credits.

**Ledger accounts** (kept separate): visitor spendable credits, held credits, promotional credits (non-withdrawable), creator earnings (pending and payable), and platform fees. Credits do not expire. Every movement has a reason and a reference to its source. The platform commission (about 20%, configurable) is applied when earnings are recognized.

**Payouts.** Creators with completed KYC are paid monthly above a minimum threshold. Earnings become payable only after a **payout hold period** (proposed 7 to 14 days, open item O-03) so that most disputes surface before money leaves the platform.

**Chargebacks and card disputes.** The provider reports a dispute as an event. The backend then:

- Records a reversal in the ledger with a reference to the original payment.
- For a membership payment: revokes or suspends the entitlement per policy.
- For a credit top-up: reverses the unspent credits; if credits were already spent, flags the user account, restricts further purchases and records a negative balance, and claws back the related creator earnings from pending or future payable earnings.
- Opens a case in the admin dashboard with evidence collection and a response deadline.
- Feeds dispute rates into monitoring, because high-risk categories are sensitive to provider dispute thresholds.

### 6.6 Real-time services and session metering

Three capabilities, each behind its own adapter so providers can differ:

| Capability | Used for | Wave | Notes |
| --- | --- | --- | --- |
| Chat | Paid community messaging, order threads, meet-request logistics threads | 1 | Backend decides who may open a thread and enforces blocks. |
| 1:1 audio/video calls | Scheduled consultations (15, 30 or 60 minutes) | 2 | Join tokens issued only by the backend for a valid booking and time window. |
| Live broadcast | Live creator events, up to 500 concurrent viewers, up to 2 hours | 2 | Creator publishes; viewers receive short-lived playback access issued after eligibility and credit checks. |

**Session metering** is the authoritative record of billable real-time sessions. It stores session start, heartbeats and end in PostgreSQL, debits held credits per minute, and revokes the viewer's access token when the balance is exhausted. Provider webhooks and usage logs are reconciled against the metering record. A creator no-show or provider failure produces a refund path defined by the SRS policy.

### 6.7 Discovery, activity and notifications

Search and browse use PostgreSQL full-text search over creator profile data. Nearby uses an indexed city/region column for opted-in creators plus the visitor's selected city; precise creator GPS is never stored and visitor coarse location is optional. For You uses the SRS-allowed signals only (interests, follows, views and likes, dismiss feedback, opted-in city) and respects the user's controls (not interested, why this, personalization off, reset). The activity feed starts as a chronological query over followed creators.

Notifications are created as in-app activity items first; push is a supplementary delivery channel. A notification or a cached item **never grants access**: the destination is authorized when opened.

### 6.8 Trust and safety

Moderation is report-driven at launch: users report content and users and can block others; reports carry a category and priority and enter admin queues with proposed response targets (1 hour critical, 24 hours high, 72 hours normal) and a one-level appeal. The module also owns verification status (18+ confirmation at registration at minimum; creator identity and liveness; both-party identity checks before offline meet requests), feature and region flags, and content restriction actions. Offline meetings are disabled by default and enabled per region only after the Section 9 gate. The safety-scan stage in 6.4 is the extension point if automated detection becomes required.

## 7. Key system flows

### 7.1 Browse, join a membership and view a post

1. Anonymous visitors read public creator information, service listings and blurred previews.
2. The visitor signs in before following, messaging, purchasing, booking or opening restricted content.
3. The app hands off the monthly membership purchase to web card checkout.
4. A verified provider event updates billing state and grants the creator-specific entitlement. Renewal, failure grace (3 days), cancellation (access to end of paid period) and expiry are enforced by the backend, with timed steps held in the scheduled-jobs table.
5. For a members-only post the backend checks current entitlement and then issues short-lived media access.

### 7.2 Publish creator content

1. A verified creator creates a post and requests upload grants through the dashboard.
2. Media goes directly to private storage; the pipeline in 6.4 validates, scans (if enabled), and generates previews and variants.
3. The creator publishes the post as public or members-only. One-off unlocks, tiers and trials are deferred.

### 7.3 Top up credits and pay for a service

1. The visitor buys a fixed-value credit pack through web checkout.
2. The backend verifies the payment event, deduplicates it, and records the credit grant in the ledger.
3. For a service, the backend re-validates price and eligibility, then records a spend or a hold. Creator-set prices and availability shown in the client are always confirmed by the backend at submission.
4. Completion, cancellation, timeout or dispute follows the SRS policy; timed rules run from the scheduled-jobs table.
5. Creator earnings and platform fees are recorded separately and settled monthly after the hold period.

### 7.4 Custom request

1. The visitor submits a request; the creator quotes a price and date or declines.
2. On acceptance the credits are held. The creator delivers in the order thread.
3. The visitor has 72 hours to approve or open a dispute; otherwise delivery is auto-approved by a scheduled job. Disputes are decided by an admin. Held credits are released or refunded according to the outcome.

### 7.5 Billable live session

1. The visitor joins a live event or consultation; the backend validates eligibility and available credits and issues a short-lived access token.
2. Session metering starts; each minute debits held credits.
3. When credits run out, or the session ends, the token is revoked and the session closes. Reconciliation compares metering records with the real-time provider's usage data.

### 7.6 Chargeback handling

Provider dispute event arrives, is deduplicated, creates a ledger reversal and a case, applies the membership and credit rules in 6.5, adjusts creator earnings, and notifies admin staff with a deadline for evidence.

### 7.7 Report and moderation

A user files a report; it enters the admin queue by category and priority. An authorized admin reviews it and takes a documented action (restrict content, suspend or reinstate an account). Every privileged action is permission-checked and written to the audit history. The affected user can appeal once.

## 8. Feature waves and gating

- **Wave 1 (P0):** accounts, discovery and follow, recurring monthly memberships, posts and previews, credits and ledger, chargeback handling, paid community messaging, custom requests, report and block, creator and admin dashboards, audit.
- **Wave 2 (P1):** scheduled consultations, live events, session metering, Notify Me, reminders and live alerts.
- **Wave 3 (P1, gated):** offline meetings, off by default, enabled per region by flag.
- **Other P1:** Nearby, For You, activity feed, greetings, referrals, mobile Creator mode.
- **P2:** one-off unlocks, tiers and trials, wishlist gifting and fulfilment.

Feature and region flags are evaluated by the backend; clients only render what the backend allows.

## 9. Security, privacy and trust boundaries

- All traffic uses encrypted transport; secrets and privileged credentials stay server-side; data is encrypted at rest.
- The backend enforces account status, creator capability, entitlements and admin permissions on every protected operation.
- Membership, credit and payment state change only after verified, idempotent backend processing and reconciliation.
- Protected originals stay in private storage; CDN or storage access is time-limited and issued only after authorization. **Notifications, deep links and cached app data never bypass access checks.**
- Visitor follows and purchases are private by default and never shown on the user's creator profile. A creator cannot follow, buy from or book their own profile.
- Nearby uses opted-in city/region only; precise creator GPS is not stored.
- Admin: separate identity, MFA, separate ingress with IP allowlist or VPN, separate rate limits, least-privilege permissions, immutable audit trail.
- **Age and identity.** Registration requires at minimum an 18+ confirmation. The level of age verification beyond that is decided after legal review (O-01) and applied identically in the SRS and the system. Creators always complete identity verification and payout KYC; both parties complete identity verification before an offline meet request.
- **Offline meeting launch gate.** Region legal approval, both-party identity verification, public-place guidance, in-app report and emergency controls, and staffed escalation procedures must all be in place before the flag is enabled in a region.
- Adult-oriented content, payment, age-verification and app-distribution requirements are release gates pending legal and policy review.

## 10. Deployment and reliability

### 10.1 Initial deployment shape

- Mobile app for iOS and Android (with the AD-07 fallback if store approval is not obtained).
- Responsive creator and admin web dashboards; admin on a separate ingress.
- Stateless API service behind a managed edge and load balancer with WAF.
- Separate worker pool from the same codebase, including the scheduler and outbox relay.
- Managed PostgreSQL with automated backups and point-in-time recovery, managed Redis, private object storage and CDN.
- External identity, payment and payout, verification, push and real-time providers behind adapters.
- Separate development, staging and production environments with isolated credentials and data.
- One launch cloud region; documented, tested restore procedure.

### 10.2 Capacity and service targets (SRS)

| Target | Value |
| --- | --- |
| Monthly active users | About 10,000 |
| Peak concurrent users | About 1,000 |
| Media volume | About 5 TB in year one |
| API read latency | p95 under 500 ms |
| Availability | 99.5% overall; 99.9% for payments and entitlement checks |
| Recovery | RPO 15 minutes; RTO 4 hours |
| Live events | 500 concurrent viewers, 2 hours |

The LLD and operations design must define measurement boundaries, in particular whether external checkout, media delivery and real-time provider time count toward each service-level measure. The 99.9% target for payments and entitlement checks needs the entitlement read path to remain available if the payment provider is down, using the last verified entitlement state in PostgreSQL.

## 11. Observability and operations

Monitor and alert on: API latency and errors; checkout and webhook reconciliation; entitlement grant delays; ledger reconciliation mismatches; chargeback and dispute rate; payout exceptions; outbox lag and overdue scheduled jobs; media processing time and safety-scan holds; queue age; push delivery; real-time session health and metering discrepancies; and admin activity. Alerts focus on payment, entitlement and data-recovery risk, not only host health.

## 12. Scaling and evolution

1. **Launch:** modular monolith, PostgreSQL, one worker pool, private media storage and CDN, chronological feed.
2. **More traffic:** scale API and workers independently; tune queries and indexes; add caching for public creator data.
3. **Media growth:** scale media workers and storage independently; adopt a specialist transcoding or streaming provider if live and call requirements demand it.
4. **Discovery growth:** move feed fan-out and recommendations to dedicated workers; add a dedicated search engine if full-text search latency requires it.
5. **Service separation:** extract payments and ledger integration, media, notifications or real-time coordination only when reliability, scale or team needs justify the cost.

PostgreSQL remains authoritative for memberships, entitlements and credits at every stage.

## 13. SRS to HLD traceability

| SRS area | HLD components and sections |
| --- | --- |
| Accounts, roles, access (6.1) | Identity and access; Sections 2, 6.2, 9 |
| Discovery (6.2) | Discovery and social; Section 6.7 |
| Memberships, media (6.3) | Membership and entitlement; Content and media; Sections 6.4, 7.1, 7.2 |
| Creator dashboard and services (6.4) | Creator dashboard; Services and orders; Sections 6.1, 6.6 |
| Activity and notifications (6.5) | Notifications; Section 6.7 |
| Credits, payments, referrals, custom requests (6.6, 6.7) | Ledger and payments; Section 6.5, 7.3, 7.4, 7.6 |
| Offline meetings and safety (6.8) | Trust and safety; Sections 6.8, 8, 9 |
| Moderation and admin (6.9) | Admin dashboard; Trust and safety; Admin and audit; Sections 6.8, 7.7 |
| Nonfunctional requirements (8) | Sections 9, 10, 11 |
| Business rules (9) | Sections 6.3, 9 |

## 14. Open architecture decisions

- Launch region and legal clearance for adult-oriented content, payments and offline meetings (O-01).
- Payment and payout providers that accept the business category, and the recurring-billing ownership choice AD-03 (O-02).
- Credit pack values, commission, payout threshold and payout hold period (O-03).
- Price bounds for memberships and services (O-04).
- Identity, age-verification, real-time (chat, calls, live) and push providers (O-05).
- Admin permission matrix (O-06) and data retention and deletion periods (O-07).
- Offline meeting fees, refunds and safety staffing (O-08).
- Moderation response and appeal policy, and whether automated illegal-content detection is legally required in the launch region (O-09).
- Accessibility conformance target (O-10).
- Approval of recommended backend and web frameworks, Prisma, and hosting provider.
- App-store approval outcome and the AD-07 fallback.

## 15. Boundary and next step

This HLD does not define tables, endpoint payloads, membership or payment state machines, permission matrices, UI layouts or recommendation algorithms. The next step is to resolve the open items that gate architecture (O-01, O-02, O-05, AD-03), then write the LLD covering the ledger and chargeback model, subscription and entitlement state machine, scheduled-jobs and outbox design, session metering, and the API contract.
