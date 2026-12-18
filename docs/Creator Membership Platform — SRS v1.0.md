# Creator Membership Platform — Software Requirements Specification

*Version 1.0 (baseline draft) · Product: mobile-first creator membership platform · Date: 3 December 2026 · Status: ready for product, legal and engineering review*

## 1. Purpose

This SRS defines what the creator membership platform shall do and the quality constraints it must meet. It is the product requirements baseline for the HLD and later LLD. It does not prescribe database schemas, API payloads, screen layouts or algorithms.

Version 1.0 incorporates the product decisions D-01 to D-18 recorded in Section 5. Requirement tags:

- **Decided**: confirmed by the product owner.
- **Proposed**: a practical default added to complete the scope; needs approval.
- **Open**: still needs a decision (listed in Section 12).

Priority: **P0** = core launch (Wave 1); **P1** = in launch scope but released later behind feature flags (Waves 2 and 3) or planned right after; **P2** = post-launch.

## 2. Product overview

The platform lets creators present and sell access to content and services. Visitors discover creators, follow them, buy a membership and access the posts and services their entitlements allow. Creators run their business through a creator dashboard. Administrators operate and moderate the platform through an admin dashboard.

| Role | Purpose | Interface |
| --- | --- | --- |
| **Visitor** | Discover creators, follow, purchase, consume content and services. Anonymous visitors can browse; signed-in visitors can transact. | Mobile app (React Native + Expo) |
| **Creator** | A capability on a normal user account (optional creator profile). Publishes content, manages membership and services, fulfils requests. | Responsive web creator dashboard; mobile Creator mode (quick actions, P1) |
| **Admin** | Separate admin identity. Manages accounts, moderation, payment exceptions, audit. | Restricted responsive web admin dashboard |

**Member** is a status, not a role: a signed-in visitor holding an active membership of a given creator.

## 3. Scope

### 3.1 In scope (launch scope, phased by feature flag)

- **Wave 1 (P0):** accounts, discovery and follow, recurring monthly membership, text/photo/video posts with blurred previews, credits and ledger, paid community messaging, custom content requests, report/block, creator and admin web dashboards, audit.
- **Wave 2 (P1):** scheduled audio/video consultations, live creator events, Notify Me, reminders and live alerts.
- **Wave 3 (P1, gated):** offline meet requests, enabled per region only after the Section 8.7 launch gate passes.
- **Other P1:** Nearby discovery, For You recommendations, activity feed, creator greetings, referral program, mobile Creator mode.

### 3.2 Out of scope / deferred

- One-off paid post unlocks (P2).
- Membership tiers and free trials (P2).
- Wishlist gifting and fulfilment (P2); wishlist is display-only at launch.
- Credit expiry, multi-region data residency, pre-moderation of all content.
- Final vendor selection, payout tax rules, UI wireframes, DB schema, API contracts.

## 4. Assumptions and constraints

- **A-01:** The product is primarily a mobile app built with React Native + Expo. (Decided)
- **A-02:** The backend is custom, not a backend-as-a-service. (Decided)
- **A-03:** Content is a mix of text, photos and video. (Decided)
- **A-04:** Members-only posts require a valid membership. (Decided)
- **C-01:** The mobile app shall contain no payment secrets or privileged backend credentials.
- **C-02:** Precise creator GPS location shall not be stored; nearby discovery uses city/region only.
- **C-03:** Purchases use web checkout through a card payment provider that supports this business category. App-store in-app purchase is not used at launch; store policy compliance must be verified before submission. (Decided, D-06)
- **C-04:** The product is adult-oriented; payment, age-verification, content and offline-meeting rules must pass legal review in the launch region before go-live. (Proposed)

## 5. Product decisions (baseline)

| ID | Topic | Decision |
| --- | --- | --- |
| D-01 | Anonymous visitor | May browse creator list, public profiles, offers, service listings and blurred previews. Sign-in required to follow, message, purchase, book or view restricted content. |
| D-02 | Account model | Single user account; creator is an optional profile on that account. Admin is a separate identity. |
| D-03 | Membership | Recurring monthly, one plan per creator. Tiers and free trial deferred. |
| D-04 | One-off unlocks | Not at launch; P2. |
| D-05 | Credits | Fixed-value top-up packs, no expiry, about 20% platform commission, monthly creator payout. |
| D-06 | Payments | Card payments via a high-risk-friendly provider, web checkout. |
| D-07 | Dashboards | Creator and admin dashboards are responsive web. Mobile Creator mode with quick actions is P1. |
| D-08 | Launch gigs | Community messaging, custom requests, scheduled consultations, live events and offline meetings, rolled out in waves. |
| D-09 | Pricing | Fixed price set by the creator within platform minimum/maximum; separate follower and member prices allowed. Per-minute billing for live events. |
| D-10 | Cancellation and refunds | Per-service policy in Section 5.7. |
| D-11 | Offline meetings | Feature flag, per region, ID verification of both parties, legal review gate. |
| D-12 | Wishlist | Display-only at launch; gifting is P2. |
| D-13 | Referrals | Promo credits to both parties after the new user's first verified purchase, 7-day hold, cap of 20 rewards per referrer per month. |
| D-14 | Recommendations | Allowed signals and four user controls as in FR-VIS-06 to FR-VIS-09. |
| D-15 | Limits | Photo 10 MB; video 10 min / 500 MB; consultation max 60 min; live event 500 concurrent viewers, max 2 hours. |
| D-16 | Region | Single launch region, finalised after legal review; data in one cloud region. |
| D-17 | Targets | 10k MAU, p95 under 500 ms, availability 99.5% (99.9% for payments and entitlement), RPO 15 min, RTO 4 h. |
| D-18 | Moderation | Report-driven moderation (see FR-MOD-01 onward and open item O-09). |

## 6. Functional requirements

### 6.1 Accounts, roles and access

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-ACC-01 | The system shall provide one user account type; creator capability exists when the user has an active creator profile. Admin identities are separate. | P0, Decided |
| FR-ACC-02 | The system shall authenticate users and enforce authorization on the server for every protected action, checking current capability and entitlement rather than a role claim in a token. | P0, Proposed |
| FR-ACC-03 | An anonymous visitor shall be able to browse creators, public profiles, offers, service listings and blurred previews, and shall be prompted to sign in for any other action. | P0, Decided |
| FR-ACC-04 | Registration shall require the user to confirm they are 18 or older. | P0, Proposed (legal baseline) |
| FR-ACC-05 | A "Become a creator" flow shall collect creator profile data and require identity verification and payout KYC before the creator can publish paid offers or receive payouts. | P0, Proposed |
| FR-ACC-06 | Creators shall manage a profile with About, Grid and Wishlist areas. Wishlist is display-only. | P0, Decided |
| FR-ACC-07 | Users shall be able to follow and unfollow creators. | P0 |
| FR-ACC-08 | A creator shall not follow, buy from or book their own profile. A user's visitor activity (follows, purchases) shall be private by default and never shown on their creator persona. | P0, Proposed |
| FR-ACC-09 | User status and creator-profile status shall be independent, so suspending one does not automatically suspend the other unless policy requires. | P0, Proposed |
| FR-ACC-10 | Admin accounts shall use separate authentication with two-factor authentication. | P0, Proposed |

### 6.2 Visitor app and discovery

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-VIS-01 | The app shall show creator profiles, the membership offer, public previews and available services. | P0 |
| FR-VIS-02 | The app shall provide search and browse entry points for creators. | P0 |
| FR-VIS-03 | The app shall provide a Nearby view prioritising creators in the visitor's selected city, then the wider region. | P1 |
| FR-VIS-04 | Nearby shall include only opted-in creators and use city/region, never precise GPS. | P1 |
| FR-VIS-05 | The app may request coarse visitor location and shall offer manual city selection as an alternative. | P1 |
| FR-VIS-06 | A For You area shall recommend creators using only: selected interests, followed creators, views and likes, dismiss feedback, and the visitor's opted-in city. Private message content, precise location and inferred sensitive attributes shall not be used. | P1, Decided |
| FR-VIS-07 | The visitor shall be able to mark a suggestion "Not interested", and this shall influence later recommendations. | P1, Decided |
| FR-VIS-08 | The app shall show a "Why this?" explanation when available. | P1, Decided |
| FR-VIS-09 | The visitor shall be able to turn personalization off and reset recommendations. | P1, Decided |

### 6.3 Memberships, content and media

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-MEM-01 | A creator shall configure one recurring monthly membership plan with a price within platform limits. | P0, Decided |
| FR-MEM-02 | A visitor shall purchase a membership through web checkout with a card payment provider; the mobile app shall hand off to that checkout. | P0, Decided |
| FR-MEM-03 | Member-only content shall be accessible only with a valid creator-specific entitlement, granted only by the backend. | P0 |
| FR-MEM-04 | Creators shall create and publish text, photo and video posts and mark each as public or member-only. | P0 |
| FR-MEM-05 | Membership lifecycle: automatic monthly renewal; on failed payment a 3-day grace period then expiry; on cancellation access continues to the end of the paid period; expiry revokes access. | P0, Proposed (grace length to confirm) |
| FR-MEM-06 | Locked posts shall display a blurred preview, media type, duration or item count, and the membership prompt. | P0 |
| FR-MEM-07 | The system shall never expose original protected media to a visitor without entitlement, including by inspecting or replaying requests. | P0 |
| FR-MEM-08 | The system shall generate blurred previews and media variants asynchronously from uploads and report processing state to the creator. | P0 |
| FR-MEM-09 | Limits: photo up to 10 MB; up to 10 items per post; video up to 10 minutes and 500 MB. | P0, Decided |
| FR-MEM-10 | One-off paid unlocks, membership tiers and free trials are not part of launch. | P2, Decided |

### 6.4 Creator dashboard and services

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-CRT-01 | The creator web dashboard shall cover profile, posts, membership, services, schedule, requests, messages and basic performance. | P0, Decided |
| FR-CRT-02 | The mobile app shall provide a Creator mode with quick actions: upload a post, reply to messages, quote a request. | P1, Decided |
| FR-CRT-03 | Creators shall create and manage service listings with a fixed price within platform min/max, and may set different follower and member prices. | P0, Decided |
| FR-CRT-04 | Paid community messaging shall be supported with a defined duration and price. | P0 |
| FR-CRT-05 | Scheduled consultations shall support audio and video, creator availability, and slots of 15, 30 or 60 minutes. | P1 (Wave 2) |
| FR-CRT-06 | Live creator events shall support a schedule, per-minute billing from held credits, automatic stop when the viewer balance is exhausted, 500 concurrent viewers and a maximum duration of 2 hours. | P1 (Wave 2) |
| FR-CRT-07 | A creator shall opt in to Nearby and choose a city/region. | P1 |
| FR-CRT-08 | A creator shall configure an automated welcome greeting for new followers or members with an optional link to a gig or free preview. | P1 |
| FR-CRT-09 | Visitors shall subscribe to Notify Me for events, and creators shall see resulting attendee information available to them. | P1 (Wave 2) |

### 6.5 Activity, messaging and notifications

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-ACT-01 | The app shall provide an Activity feed of posts and updates from followed creators with unread state. | P1 |
| FR-ACT-02 | Activity items shall open the related post, gig, event or schedule. | P1 |
| FR-ACT-03 | The system shall send creator greetings after a configured trigger and delay, labelled as automated. | P1 |
| FR-ACT-04 | The system shall support in-app conversation between eligible users and creators, including threads for custom orders and accepted meet requests. | P0 |
| FR-ACT-05 | The system shall send reminders before a subscribed event and an alert when the creator goes live. | P1 (Wave 2) |
| FR-ACT-06 | Notifications shall not grant access; access is checked when the destination is opened. | P0 |

### 6.6 Credits, payments, referrals and custom requests

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-PAY-01 | The app shall show the credit balance and allow top-up through fixed-value credit packs. Credits do not expire. | P0, Decided |
| FR-PAY-02 | The system shall record every credit grant, hold, spend, release and refund in an auditable ledger, keeping visitor spendable credits, held credits, promo credits, creator earnings and platform fees as separate accounts. | P0 |
| FR-PAY-03 | The backend shall validate payment confirmation server-to-server; a client-side success screen shall never grant credits, membership or access. | P0 |
| FR-PAY-04 | The platform shall retain a configurable commission, initially about 20%, from creator earnings. | P0, Decided (exact value to confirm) |
| FR-PAY-05 | Creators with completed KYC shall be paid monthly once earnings exceed a minimum payout threshold. | P0, Decided (threshold open) |
| FR-PAY-06 | A visitor shall submit a custom content request; the creator shall quote price and delivery date or decline. | P0 |
| FR-PAY-07 | On quote acceptance the agreed credits shall be held; the creator delivers in the order thread; the visitor has 72 hours to approve or open a dispute, otherwise delivery is auto-approved. | P0, Decided |
| FR-PAY-08 | The system shall issue personal referral links or codes. When a referred user completes a first verified purchase of at least the minimum amount, both users receive promo credits after a 7-day hold. | P1, Decided |
| FR-PAY-09 | Referral rewards shall be capped at 20 per referrer per month; promo credits are non-withdrawable; self-referral and duplicate device or payment-fingerprint referrals shall be blocked. | P1, Decided |

### 6.7 Service cancellation, refund and dispute policy

| Service | Rule |
| --- | --- |
| Community messaging | If the creator does not reply within 48 hours the credits are refunded automatically. |
| Consultation | Visitor cancels 24 hours or more before start: full refund. Cancels within 24 hours: no refund. Creator cancels or no-shows: full refund. Visitor no-show: no refund. |
| Live event | Billed per minute from held credits; no refund for minutes used; creator no-show: full refund. |
| Custom request | Cancel before quote acceptance: free. Creator timeout after acceptance: automatic refund. After delivery: 72-hour approve or dispute window, auto-approve afterwards. Disputes are decided by an admin. |
| Offline meeting | Fee and refund terms shown before submission; terms defined with the Section 8.7 gate. |

These rules are Decided (D-10); exact timeout values may be tuned by configuration.

### 6.8 Offline meetings and safety (Wave 3, gated)

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-SAFE-01 | Offline meet requests shall be disabled by default and enabled only by creator opt-in. | P1, Decided |
| FR-SAFE-02 | The feature shall be enabled per region by feature flag and only after legal review of that region. | P1, Decided |
| FR-SAFE-03 | Both the creator and the visitor shall pass identity verification before a meet request can be sent or accepted. | P1, Decided |
| FR-SAFE-04 | A visitor shall propose dates and a note; fee and refund terms shall be shown before submission. | P1 |
| FR-SAFE-05 | The creator shall accept, decline or propose changes; acceptance opens an in-app logistics thread. | P1 |
| FR-SAFE-06 | The meet fee shall be held in credits until the meeting outcome is resolved. | P1, Proposed |
| FR-SAFE-07 | The app shall show public-place guidance and provide an in-app report/emergency action. After the date both parties may give feedback or report an issue. | P1, Proposed |
| FR-SAFE-08 | Safety operations, eligibility, cancellation and escalation procedures shall be defined and staffed before the flag is enabled in any region. | P0 launch gate |

### 6.9 Moderation and admin dashboard

| ID | Requirement | Priority / tag |
| --- | --- | --- |
| FR-MOD-01 | Moderation is report-driven: users can report content, users and safety issues, and block users. | P0, Decided |
| FR-MOD-02 | Reports shall carry a category (illegal content, harassment, fraud or spam, impersonation, safety) and a priority. | P0, Proposed |
| FR-MOD-03 | Target first-response times: critical reports 1 hour, high 24 hours, normal 72 hours. | P0, Proposed (open item O-09) |
| FR-MOD-04 | Users shall be able to appeal a moderation action once; appeals are reviewed within 7 days. | P0, Proposed (open item O-09) |
| FR-ADM-01 | A separate, restricted admin web dashboard shall be provided. | P0, Decided |
| FR-ADM-02 | Admins shall search and inspect user and creator accounts. | P0 |
| FR-ADM-03 | Admins shall review reports and take documented moderation actions, including suspend, reinstate and restrict content. | P0 |
| FR-ADM-04 | Admins shall view memberships, payment and credit exceptions, custom-request disputes and meeting reports, limited by permission. | P1 |
| FR-ADM-05 | Privileged admin actions shall be recorded in an audit history. | P0 |
| FR-ADM-06 | Admin privileges shall be restricted by authorization level; the permission matrix is to be defined. | P0 |

## 7. External interfaces

- **Mobile app:** React Native + Expo, HTTPS only.
- **Creator and admin dashboards:** responsive web; admin with stronger authentication and access restrictions.
- **Identity provider:** sign-up/sign-in and token validation; provider and login methods open.
- **Payment provider:** card payments via a provider accepting this business category; verifiable server-to-server events; payouts via a KYC-capable payout provider.
- **Identity and age verification provider:** creator ID and liveness, and offline-meeting verification for both parties.
- **Object storage and CDN:** private media upload and authorized delivery.
- **Real-time provider:** chat, audio/video consultations and live events.
- **Push provider:** reminders and live alerts, supplementary to in-app activity.

## 8. Nonfunctional requirements

| ID | Requirement |
| --- | --- |
| NFR-SEC-01 | All traffic shall use encrypted transport; secrets remain server-side; data encrypted at rest. |
| NFR-SEC-02 | The backend shall enforce authorization for memberships, media, messages, bookings and admin actions. |
| NFR-SEC-03 | Payment and credit operations shall be protected against duplicate delivery, replay and inconsistent retries. |
| NFR-PRI-01 | Only the location precision needed shall be collected; creator location is city/region level. |
| NFR-PRI-02 | Retention and deletion behavior shall be defined for account, location, message, payment and media data. |
| NFR-PERF-01 | At launch scale of about 10k monthly active users and 1k peak concurrent users, API read p95 shall be under 500 ms. |
| NFR-PERF-02 | Media upload and processing shall not block normal API use; clients receive processing state and retry guidance. |
| NFR-AVL-01 | Availability target 99.5% overall and 99.9% for payments and entitlement checks. |
| NFR-AVL-02 | Recovery point objective 15 minutes; recovery time objective 4 hours. |
| NFR-REL-01 | Retried jobs and payment callbacks shall not create duplicate entitlements, ledger entries, referral rewards or notifications. |
| NFR-OBS-01 | The system shall log and monitor API failures, payment reconciliation, entitlement delays, media processing, queue delays and real-time provider failures. |
| NFR-ACC-01 | Mobile and dashboards shall support accessible navigation and assistive technology; conformance level open. |
| NFR-SCALE-01 | API and background workloads shall scale independently; initial media volume estimate is about 5 TB in year one. |
| NFR-RES-01 | Data shall reside in a single cloud region chosen after legal review, with an architecture that allows adding regions later. |

## 9. Business rules and invariants

1. Only the backend can grant or revoke membership entitlements.
2. Without entitlement a visitor sees only the approved preview and offer details.
3. Membership renewal, grace, cancellation and expiry follow one published policy across app and dashboards.
4. Every credit movement has a reason and a traceable reference (purchase, booking, order, referral, refund or adjustment).
5. Held credits are not spendable until released or refunded per the order outcome.
6. Prices and availability are re-confirmed by the backend at purchase or booking time.
7. Creator opt-in is required before Nearby exposure or offline meet requests.
8. A creator cannot buy from or follow their own profile; visitor activity stays private by default.
9. Creator earnings and visitor spendable credits are separate ledger accounts; promo credits are never withdrawable.
10. Admin actions that change account, content, payment or access state are permission-checked and audited.
11. Push notifications and cached data never bypass current access checks.
12. Offline meetings are enabled only per region, after the launch gate passes.

## 10. Acceptance criteria for core release (Wave 1)

- A visitor can discover a creator, view the public profile and offer, and understand what membership unlocks, without signing in.
- A visitor without valid membership cannot retrieve an original members-only asset, even by replaying mobile requests.
- A verified membership purchase grants the correct creator-specific entitlement; cancellation, grace and expiry follow FR-MEM-05.
- A creator can complete onboarding, publish a text, photo or video post and choose public or member-only access.
- A user can top up credits, buy paid messaging and complete a custom request, including hold, delivery, approval and dispute paths.
- Repeated payment callbacks do not duplicate entitlements, credits or ledger movements.
- A user can report content or a user and block another user; an authorized admin can review the report, act, and see the action in the audit history.
- Each Wave 2 and Wave 3 capability has an approved happy path and cancellation/failure path before it is enabled.

## 11. Traceability

| Source | Sections |
| --- | --- |
| Original description: creator platform, paid membership, three roles, dashboards | 2, 3, 6.1, 6.3, 6.9 |
| Screenshot: About/Grid/Wishlist, messaging, live event, consultation, follower/member prices, credits | 6.1, 6.4, 6.5, 6.6 |
| Feature spec: Meet Request | 6.8 |
| Feature spec: Nearby, Smart Matching | 6.2 |
| Feature spec: Activity, Notify Me, Greetings | 6.4, 6.5 |
| Feature spec: Custom Request, Referral | 6.6 |
| Feature spec: Blurred Previews | 6.3 |
| Decisions D-01 to D-18 | 5 |

## 12. Remaining open items

| ID | Item |
| --- | --- |
| O-01 | Launch region and legal clearance for adult-oriented content, payments and offline meetings (blocks region-dependent choices, D-16). |
| O-02 | Payment provider and payout provider selection; acceptance of this business category. |
| O-03 | Exact credit value per pack, platform commission percentage, payout minimum threshold. |
| O-04 | Platform minimum and maximum prices for membership and services. |
| O-05 | Identity, age-verification, real-time (chat, call, live) and push provider selection. |
| O-06 | Admin permission matrix and admin roles. |
| O-07 | Data retention and deletion periods. |
| O-08 | Offline meeting fee, refund terms and safety staffing plan. |
| O-09 | Moderation baseline: report-driven moderation was chosen. Confirm the proposed response times and appeal process in FR-MOD-03 and FR-MOD-04, and decide whether to add a legal minimum such as automated detection of illegal content and mandatory reporting duties, which many regions require regardless of the report-driven model. |
| O-10 | Accessibility conformance level. |

## 13. Relationship to the HLD

After O-01 and O-02 are resolved, update the HLD to show the visitor mobile app, creator and admin web dashboards, the paid-access boundary, the payment and credit ledger flows, feature-flagged service waves, and external real-time and verification services. The LLD follows the approved SRS and HLD.
