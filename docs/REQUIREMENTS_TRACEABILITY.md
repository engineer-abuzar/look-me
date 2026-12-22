# Requirements Traceability Matrix

**Source baseline:** SRS v1.0, HLD v1.0, LLD v1.0, Engineering Standards v1.0  
**Supporting implementation artifacts:** `docs/schema.prisma`, `docs/constraints.sql`  
**Status key:**

- `NOT_IMPLEMENTED`: no repository or runtime evidence proves implementation.
- `DESIGN_ONLY`: the source defines behavior/contracts but application code is absent.
- `DEFERRED`: explicitly post-launch or P2.
- `GATED`: cannot be enabled until the documented legal/region/provider gate passes.
- `BLOCKED`: a source open decision prevents a complete implementation.
- `PARTIAL`: repository evidence proves a subset; the remaining scope is stated in the row or implementation status.

No `PARTIAL_SPEC` status is used; specification gaps with partial implementation evidence are recorded as `PARTIAL`.

No row below is marked fully implemented or complete.

## 1. Functional requirements

| ID         | Wave / priority | Requirement evidence                                                                                 | HLD / LLD mapping                 | Database / jobs / APIs                                   | Open decision | Status          |
| ---------- | --------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------- | -------------------------------------------------------- | ------------- | --------------- |
| FR-ACC-01  | W1/P0           | SRS 6.1: one user account; optional creator capability; separate admin identity                      | HLD 2, 6.1-6.2, 9; LLD 3.1, 8.1   | User, CreatorProfile, AdminUser                          | OD-15, OD-30  | PARTIAL         |
| FR-ACC-02  | W1/P0           | SRS 6.1: authenticate and server-authorize current capability/entitlement                            | HLD 2, 9; LLD 8.1-8.5             | `GET /v1/me`; owner-scoped creator application/status    | OD-04, OD-15  | PARTIAL         |
| FR-ACC-03  | W1/P0           | SRS 6.1: anonymous browse and sign-in prompt for protected actions                                   | HLD 2, 7.1; LLD 12.1-12.4         | Anon auth levels                                         | OD-01         | NOT_IMPLEMENTED |
| FR-ACC-04  | W1/P0           | SRS 6.1: registration requires 18+ confirmation                                                      | HLD 9; LLD 3.1, 8.1, 12.1         | User.adultConfirmedAt; POST /auth/register               | OD-01         | PARTIAL         |
| FR-ACC-05  | W1/P0           | SRS 6.1: pending application; verification/KYC still required for paid features                      | HLD 9; LLD 3.1, 7.4, 12.1         | `POST/GET /v1/me/creator`; verification absent           | OD-04         | PARTIAL         |
| FR-ACC-06  | W1/P0           | SRS 6.1: onboarding collects profile data; Grid/Wishlist management absent                           | HLD 6.1; LLD 3.1                  | CreatorProfile; Grid/Wishlist behavior absent            | None          | PARTIAL         |
| FR-ACC-07  | W1/P0           | SRS 6.1: follow/unfollow                                                                             | HLD 6.7; LLD 3.1, 12.2            | Follow; follow endpoints                                 | None          | NOT_IMPLEMENTED |
| FR-ACC-08  | W1/P0           | SRS 6.1: no creator self-follow/purchase/booking; visitor activity private                           | HLD 9; LLD 8.5, constraints.sql   | DB self-dealing CHECKs                                   | None          | NOT_IMPLEMENTED |
| FR-ACC-09  | W1/P0           | SRS 6.1: initial User and CreatorProfile statuses are independent                                    | HLD 9; LLD 3.1                    | User.status unchanged on creator application             | OD-15         | PARTIAL         |
| FR-ACC-10  | W1/P0           | SRS 6.1: separate admin authentication and TOTP MFA                                                  | HLD 6.1, 9-10; LLD 3.1, 8.1       | AdminUser, AdminSession; `/v1/admin/auth/*`; admin web auth | Provisioning / ingress | PARTIAL         |
| FR-VIS-01  | W1/P0           | SRS 6.2: creator profile, membership offer, previews and services                                    | HLD 7.1; LLD 12.2-12.3            | Creator/profile/public-post endpoints                    | OD-10         | NOT_IMPLEMENTED |
| FR-VIS-02  | W1/P0           | SRS 6.2: search and browse                                                                           | HLD 6.7, 12; LLD 11.1, 12.2       | PostgreSQL full-text and creator search                  | None          | NOT_IMPLEMENTED |
| FR-VIS-03  | P1/Other        | SRS 6.2: Nearby prioritises selected city then region                                                | HLD 6.7; LLD 11.2                 | Indexed city/region; `/creators/nearby`                  | OD-01         | GATED           |
| FR-VIS-04  | P1/Other        | SRS 6.2: Nearby opted-in creators only; city/region no GPS                                           | HLD 9; LLD 11.2                   | CreatorProfile opt-in fields                             | OD-01         | GATED           |
| FR-VIS-05  | P1/Other        | SRS 6.2: coarse location or manual city                                                              | HLD 6.7; LLD 11.2                 | Server stores city/region only                           | OD-01         | GATED           |
| FR-VIS-06  | P1/Other        | SRS 6.2: For You uses only allowed signals                                                           | HLD 6.7, 9; LLD 11.3              | RecommendationFeedback, interests/follows/views/likes    | OD-29         | GATED           |
| FR-VIS-07  | P1/Other        | SRS 6.2: Not interested influences recommendations                                                   | LLD 11.3, 12.2                    | RecommendationFeedback; unique feedback row              | OD-29         | GATED           |
| FR-VIS-08  | P1/Other        | SRS 6.2: Why this explanation when available                                                         | LLD 11.3                          | `why` text in for-you response                           | OD-29         | GATED           |
| FR-VIS-09  | P1/Other        | SRS 6.2: personalization off/reset                                                                   | LLD 11.3, 12.1/12.2               | User.personalizationOn; feedback reset                   | OD-29         | GATED           |
| FR-MEM-01  | W1/P0           | SRS 6.3: one recurring monthly plan at platform bounds                                               | HLD 7.1; LLD 3.2, 12.6            | MembershipPlan; active partial unique index              | OD-10         | BLOCKED         |
| FR-MEM-02  | W1/P0           | SRS 6.3: web card checkout hands off from app                                                        | HLD 3.2/7.1; LLD 7.1-7.2          | `/checkout/membership`; payment adapter                  | OD-02, OD-03  | BLOCKED         |
| FR-MEM-03  | W1/P0           | SRS 6.3: only backend grants creator-specific valid entitlement                                      | HLD 7.1/9; LLD 3.2, 5.1, 8.2, 9.3 | Entitlement, access policy                               | OD-02, OD-03  | BLOCKED         |
| FR-MEM-04  | W1/P0           | SRS 6.3: text/photo/video posts, public/member-only                                                  | HLD 7.2; LLD 3.3, 12.3            | Public text Post publish/get endpoint                    | OD-14         | PARTIAL         |
| FR-MEM-05  | W1/P0           | SRS 6.3: renew; failed payment 3-day grace; cancellation to period end; expiry                       | HLD 7.1; LLD 5.1, 6.3             | Subscription/Entitlement; GRACE_EXPIRE/PERIOD_END_EXPIRE | OD-03, OD-23  | BLOCKED         |
| FR-MEM-06  | W1/P0           | SRS 6.3: locked-post blurred preview plus metadata/prompt                                            | LLD 8.2, 9.2-9.3                  | PreviewKey; post/media delivery responses                | OD-14         | NOT_IMPLEMENTED |
| FR-MEM-07  | W1/P0           | SRS 6.3: originals never exposed without entitlement                                                 | HLD 9; LLD 8.2, 9.3, 14.3         | Private originals; signed renditions; access tests       | None          | NOT_IMPLEMENTED |
| FR-MEM-08  | W1/P0           | SRS 6.3: asynchronous preview/variant processing and state                                           | HLD 6.4; LLD 9.1-9.2              | MediaAsset, MEDIA_PROCESS, status API                    | OD-14, OD-17  | BLOCKED         |
| FR-MEM-09  | W1/P0           | SRS 6.3: photo/video/media-count limits                                                              | HLD 6.4; LLD 9.1, constraints.sql | 10 MB/10 min/500 MB/10 items checks                      | OD-14         | NOT_IMPLEMENTED |
| FR-MEM-10  | P2              | SRS 6.3: unlocks/tiers/trials are not launch scope                                                   | HLD 8; LLD 15                     | No implementation milestone                              | None          | DEFERRED        |
| FR-CRT-01  | W1/P0           | SRS 6.4: creator web dashboard profile/posts/membership/services/schedule/requests/messages/earnings | HLD 6.1; LLD 12.6                 | Creator dashboard API                                    | OD-15         | NOT_IMPLEMENTED |
| FR-CRT-02  | P1/Other        | SRS 6.4: mobile Creator quick actions                                                                | HLD 6.1; LLD 12.6                 | Mobile app + existing creator APIs                       | OD-21         | GATED           |
| FR-CRT-03  | W1/P0           | SRS 6.4: fixed-price follower/member service listings within bounds                                  | HLD 6.6; LLD 3.5, 12.6            | ServiceListing; service endpoints                        | OD-10         | BLOCKED         |
| FR-CRT-04  | W1/P0           | SRS 6.4: paid community messaging with duration and price                                            | HLD 6.6; LLD 5.2, 10.1            | MESSAGING order, Conversation, timeout job               | OD-10         | BLOCKED         |
| FR-CRT-05  | W2/P1           | SRS 6.4: consultations audio/video, availability, 15/30/60 slots                                     | HLD 6.6/8; LLD 5.2, 10.2          | Consultation Booking, CallAdapter                        | OD-04, OD-10  | GATED           |
| FR-CRT-06  | W2/P1           | SRS 6.4: live events, per-minute held credits, 500 viewers, 2h                                       | HLD 6.6/8/10.2; LLD 10.3-10.4     | LiveEvent, SessionParticipant, METER_TICK                | OD-04, OD-13  | GATED           |
| FR-CRT-07  | P1/Other        | SRS 6.4: opt-in Nearby city/region                                                                   | HLD 6.7; LLD 11.2, 12.6           | CreatorProfile nearby fields/settings                    | OD-01         | GATED           |
| FR-CRT-08  | P1/Other        | SRS 6.4: automated welcome greeting trigger/delay/link                                               | HLD 6.7; LLD 6.3, 13              | GREETING_SEND, automated Message                         | OD-30         | GATED           |
| FR-CRT-09  | W2/P1           | SRS 6.4: Notify Me and creator subscriber information                                                | HLD 8; LLD 3.5, 10.5, 12.5/12.6   | NotifyMe, EVENT_REMINDER                                 | OD-04         | GATED           |
| FR-ACT-01  | P1/Other        | SRS 6.5: Activity feed posts/updates followed creators with unread                                   | HLD 6.7; LLD 11.4                 | Notification/UserFeedState/activity endpoint             | OD-21         | GATED           |
| FR-ACT-02  | P1/Other        | SRS 6.5: activity items open post/gig/event/schedule                                                 | HLD 6.7; LLD 11.4, 13             | Preview-safe Notification payload/deep link              | OD-21         | GATED           |
| FR-ACT-03  | P1/Other        | SRS 6.5: greeting after trigger/delay, labelled automated                                            | LLD 6.3, 10.1, 13                 | GREETING_SEND, AUTOMATED message                         | OD-30         | GATED           |
| FR-ACT-04  | W1/P0           | SRS 6.5: eligible in-app conversation, custom and meet threads                                       | HLD 6.6; LLD 10.1                 | Conversation, Message, ChatAdapter                       | OD-04, OD-18  | BLOCKED         |
| FR-ACT-05  | W2/P1           | SRS 6.5: event reminders and live alerts                                                             | HLD 8; LLD 6.3, 10.5, 13          | EVENT_REMINDER, live outbox/push                         | OD-04         | GATED           |
| FR-ACT-06  | W1/P0           | SRS 6.5: notifications never grant access                                                            | HLD 6.7/9; LLD 8.2, 13            | Access recheck on destination                            | None          | NOT_IMPLEMENTED |
| FR-PAY-01  | W1/P0           | SRS 6.6: display balance; fixed packs; no expiry                                                     | HLD 6.5; LLD 3.4, 12.4            | CreditPack, wallet endpoints                             | OD-07         | BLOCKED         |
| FR-PAY-02  | W1/P0           | SRS 6.6: ledger for every grant/hold/spend/release/refund                                            | HLD 6.5; LLD 3.4, 4               | Separate ledger accounts and entries                     | OD-07, OD-08  | BLOCKED         |
| FR-PAY-03  | W1/P0           | SRS 6.6: server-to-server payment confirmation only                                                  | HLD 6.5/9; LLD 7.2                | WebhookEvent, signature pipeline                         | OD-02         | BLOCKED         |
| FR-PAY-04  | W1/P0           | SRS 6.6: configurable commission, initially about 20%                                                | LLD 4.1/14.2                      | commissionBps config and fee split                       | OD-08         | BLOCKED         |
| FR-PAY-05  | W1/P0           | SRS 6.6: monthly payouts for completed KYC above threshold                                           | HLD 6.5; LLD 4.1, 6.3             | EarningLot, Payout, PAYOUT_RUN                           | OD-04, OD-09  | BLOCKED         |
| FR-PAY-06  | W1/P0           | SRS 6.6: custom request, creator quote/decline                                                       | LLD 5.2, 12.5                     | CustomRequest, quote endpoints                           | OD-12         | BLOCKED         |
| FR-PAY-07  | W1/P0           | SRS 6.6: quote hold, delivery, 72h approval/dispute, auto-approval                                   | HLD 7.4; LLD 5.2, 6.3             | APPROVAL_AUTO, hold/release/refund                       | OD-12         | BLOCKED         |
| FR-PAY-08  | P1/Other        | SRS 6.6: referral link/code; promo reward after first verified purchase + 7-day hold                 | HLD 6.2/8; LLD 11.5               | Referral, REFERRAL_RELEASE                               | OD-11         | GATED           |
| FR-PAY-09  | P1/Other        | SRS 6.6: 20 rewards/month/referrer, non-withdrawable, abuse block                                    | LLD 11.5, 8.5                     | Referral monthly cap/fingerprint/device checks           | OD-11         | GATED           |
| FR-SAFE-01 | W3/P1           | SRS 6.8: offline meet disabled by default and creator opt-in                                         | HLD 8-9; LLD 5.2/12.5             | FeatureFlag, CreatorProfile.meetOptIn                    | OD-18, OD-19  | GATED           |
| FR-SAFE-02 | W3/P1           | SRS 6.8: per-region flag only after legal review                                                     | HLD 8-9; LLD 12.7                 | Region-aware FeatureFlag                                 | OD-01         | GATED           |
| FR-SAFE-03 | W3/P1           | SRS 6.8: both parties identity-verified before meet request/accept                                   | HLD 9; LLD 5.2, constraints.sql   | VerificationRecord                                       | OD-04, OD-18  | GATED           |
| FR-SAFE-04 | W3/P1           | SRS 6.8: visitor proposes dates/note and sees terms                                                  | LLD 5.2/12.5                      | MeetRequest, meet endpoint                               | OD-18         | GATED           |
| FR-SAFE-05 | W3/P1           | SRS 6.8: creator accept/decline/counter; acceptance logistics thread                                 | LLD 5.2/10.1                      | Meet state machine/Conversation                          | OD-18, OD-19  | GATED           |
| FR-SAFE-06 | W3/P1           | SRS 6.8: meet fee held until outcome                                                                 | LLD 5.2                           | held credits/refund/release                              | OD-18         | GATED           |
| FR-SAFE-07 | W3/P1           | SRS 6.8: public-place guidance, report/emergency action, feedback/report                             | HLD 9; LLD 12.5/12.6a             | Meet feedback/report endpoints                           | OD-18         | GATED           |
| FR-SAFE-08 | W3/P0 gate      | SRS 6.8: safety operations/eligibility/cancellation/escalation defined and staffed                   | HLD 9; LLD 15 M7                  | Operational gate, runbook                                | OD-18, OD-19  | GATED           |
| FR-MOD-01  | W1/P0           | SRS 6.9: report content/user/safety issue and block                                                  | HLD 7.7; LLD 3.6/5.3/12.5-12.6a   | Report, Block, report/block endpoints                    | OD-16         | NOT_IMPLEMENTED |
| FR-MOD-02  | W1/P0           | SRS 6.9: report category and priority                                                                | LLD 3.6                           | Report category/priority enums                           | OD-16         | NOT_IMPLEMENTED |
| FR-MOD-03  | W1/P0           | SRS 6.9: first response 1h/24h/72h                                                                   | HLD 6.8; LLD 14.1                 | Report SLA monitoring                                    | OD-16         | BLOCKED         |
| FR-MOD-04  | W1/P0           | SRS 6.9: one appeal; decide within 7 days                                                            | HLD 6.8/7.7; LLD 3.6/5.3          | Appeal unique(actionId)                                  | OD-16         | BLOCKED         |
| FR-ADM-01  | W1/P0           | SRS 6.9: separate restricted admin dashboard                                                         | HLD 6.1/9-10; LLD 8.1/12.7        | Admin ingress/session/routes                             | OD-15         | BLOCKED         |
| FR-ADM-02  | W1/P0           | SRS 6.9: search/inspect accounts and creators                                                        | LLD 12.7                          | `/admin/v1/accounts`                                     | OD-15         | BLOCKED         |
| FR-ADM-03  | W1/P0           | SRS 6.9: review reports and document suspend/reinstate/restrict                                      | LLD 5.3/12.7                      | Report/ModerationAction/AuditLog                         | OD-15         | BLOCKED         |
| FR-ADM-04  | P1              | SRS 6.9: review payments, credit exceptions, disputes and meeting reports by permission              | HLD 6.1; LLD 12.7                 | Admin payments/disputes/orders/meeting APIs              | OD-15         | GATED           |
| FR-ADM-05  | W1/P0           | SRS 6.9: audit every privileged action                                                               | HLD 9; LLD 8.3                    | AuditLog append-only                                     | OD-15         | NOT_IMPLEMENTED |
| FR-ADM-06  | W1/P0           | SRS 6.9: authorization levels/permission matrix                                                      | HLD 9; LLD 8.3                    | Role guards and proposed matrix                          | OD-15         | BLOCKED         |

## 2. Nonfunctional requirements

| ID           | Requirement evidence                                                       | LLD / engineering mapping        | Verification / status                                                                                                                           | Blocking decision |
| ------------ | -------------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| NFR-SEC-01   | SRS 8: encrypted transport, server-side secrets, data at rest encryption   | HLD 9-10; LLD 8/9; Engineering 8 | Security review and config checks                                                                                                               | OD-05             |
| NFR-SEC-02   | SRS 8: authorize memberships, media, messages, bookings and admin actions  | LLD 8.2-8.3/9.3/10               | Wrong-role/access/security tests                                                                                                                | OD-15             |
| NFR-SEC-03   | SRS 8: duplicate/replay/retry protection                                   | LLD 4.2, 6, 7.2                  | Replay/concurrency/job tests                                                                                                                    | OD-02             |
| NFR-PRI-01   | SRS 8: minimum location precision; city/region only                        | HLD 9; LLD 11.2                  | Privacy review/data inspection                                                                                                                  | OD-01             |
| NFR-PRI-02   | SRS 8: retention/deletion policy                                           | LLD 1/16.1                       | Retention implementation and deletion tests                                                                                                     | OD-20             |
| NFR-PERF-01  | SRS 8: 10k MAU/1k peak; API read p95 under 500 ms                          | HLD 10.2; LLD 14.1/14.3          | 1k load test                                                                                                                                    | OD-22             |
| NFR-PERF-02  | SRS 8: asynchronous media processing with state/retry guidance             | HLD 6.4; LLD 9                   | Processing/load tests                                                                                                                           | OD-14             |
| NFR-AVL-01   | SRS 8: 99.5% overall; 99.9% payment/entitlement                            | HLD 10.2; LLD 14.1               | SLO/monitoring                                                                                                                                  | OD-22             |
| NFR-AVL-02   | SRS 8: RPO 15m/RTO 4h                                                      | HLD 10.1                         | Restore drill                                                                                                                                   | OD-05             |
| NFR-REL-01   | SRS 8: retries never duplicate entitlements/ledger/referrals/notifications | HLD 6.3; LLD 4/6/7               | Replay/property/job tests                                                                                                                       | OD-02             |
| NFR-OBS-01   | SRS 8: monitor payment, entitlement, media, queue and realtime failures    | HLD 11; LLD 14.1; Engineering 7  | PARTIAL: API/worker metrics and runbooks exist; alert-rule configuration and required backlog/outbox/DEAD/ledger-mismatch alerts are incomplete | OD-05             |
| NFR-ACC-01   | SRS 8: accessible mobile/dashboards; level open                            | Engineering 8/9                  | Accessibility test target                                                                                                                       | OD-21             |
| NFR-SCALE-01 | SRS 8: independent API/worker scaling; 5 TB/year estimate                  | HLD 10.1/12                      | Deployment/load design                                                                                                                          | OD-05             |
| NFR-RES-01   | SRS 8: single launch region; multi-region-ready architecture               | HLD 3/10/12; LLD 1               | Region deployment/config test                                                                                                                   | OD-01             |

## 3. Business invariants

| ID    | Business invariant                                                    | Enforcement evidence     | Status          |
| ----- | --------------------------------------------------------------------- | ------------------------ | --------------- |
| BR-01 | Only backend grants/revokes membership entitlements                   | LLD 3.2, 5.1, 8.2        | NOT_IMPLEMENTED |
| BR-02 | Without entitlement, only preview/offer details                       | LLD 8.2, 9.3             | NOT_IMPLEMENTED |
| BR-03 | One published renewal/grace/cancel/expiry policy                      | LLD 5.1                  | NOT_IMPLEMENTED |
| BR-04 | Every credit movement has reason and traceable reference              | LLD 3.4, 4.1             | NOT_IMPLEMENTED |
| BR-05 | Held credits stay held until release/refund                           | LLD 4.1, 5.2             | NOT_IMPLEMENTED |
| BR-06 | Price/availability re-confirmed server-side                           | LLD 7.1, 12.4-12.5       | NOT_IMPLEMENTED |
| BR-07 | Nearby/meet require creator opt-in                                    | HLD 9; LLD 3.1, 5.2      | NOT_IMPLEMENTED |
| BR-08 | No self-follow/purchase/booking; visitor activity private             | LLD 8.5, constraints.sql | NOT_IMPLEMENTED |
| BR-09 | Creator earnings and visitor credits separate; promo not withdrawable | LLD 3.4, 4.1             | NOT_IMPLEMENTED |
| BR-10 | Admin state changes are permission checked/audited                    | LLD 8.3, 12.7            | NOT_IMPLEMENTED |
| BR-11 | Notifications/cached data never bypass access                         | LLD 8.2, 9.3, 13         | NOT_IMPLEMENTED |
| BR-12 | Offline meetings only in approved region after gate                   | LLD 5.2, 12.5, 15 M7     | GATED           |

## 4. Product decisions and launch scope

| ID   | Decision evidence                                                                  | Implementation consequence               | Status                |
| ---- | ---------------------------------------------------------------------------------- | ---------------------------------------- | --------------------- |
| D-01 | SRS 5: anonymous browse; sign-in for protected action                              | Anon/User route split                    | NOT_IMPLEMENTED       |
| D-02 | SRS 5: single User account; creator capability; separate Admin identity            | User/CreatorProfile/AdminUser models     | NOT_IMPLEMENTED       |
| D-03 | SRS 5: monthly, one plan, no tiers/trials                                          | MembershipPlan partial active unique     | NOT_IMPLEMENTED       |
| D-04 | SRS 5: P2 one-off unlocks                                                          | Excluded until P2                        | DEFERRED              |
| D-05 | SRS 5: fixed credit packs, no expiry, approx 20%, monthly payout                   | Ledger/credit/payout configuration       | BLOCKED               |
| D-06 | SRS 5: web card checkout, no app IAP                                               | Checkout adapter; mobile browser handoff | BLOCKED               |
| D-07 | SRS 5: responsive creator/admin web, mobile Creator P1                             | M4/M6 work                               | NOT_IMPLEMENTED/GATED |
| D-08 | SRS 5: messaging, requests, consultation, live, offline by waves                   | M4-M7 sequencing                         | NOT_IMPLEMENTED       |
| D-09 | SRS 5: fixed creator prices within bounds; follower/member prices; live per-minute | ServiceListing and LiveEvent             | BLOCKED               |
| D-10 | SRS 5: cancellation/refund policy in 6.7                                           | Order state machines                     | PARTIAL               |
| D-11 | SRS 5: regional, verified, legally gated offline meetings                          | M7 only                                  | GATED                 |
| D-12 | SRS 5: Wishlist display-only                                                       | WishlistItem                             | NOT_IMPLEMENTED       |
| D-13 | SRS 5: referral promo credits, hold/cap                                            | Referral state and ledger                | GATED                 |
| D-14 | SRS 5: allowed recommendation signals and controls                                 | For You implementation                   | GATED                 |
| D-15 | SRS 5: limits 10 MB/10min/500MB/60m/500/2h                                         | Database and state checks                | PARTIAL               |
| D-16 | SRS 5: single launch region, decided after legal review                            | Region configuration                     | BLOCKED               |
| D-17 | SRS 5: 10k MAU, p95<500ms, 99.5/99.9, RPO/RTO                                      | Operations targets                       | NOT_IMPLEMENTED       |
| D-18 | SRS 5: report-driven moderation                                                    | Report/ModerationAction workflow         | NOT_IMPLEMENTED       |

## 5. State-machine traceability

| Machine         | Source      | Validated transitions                                                        | Scheduled effects                                           | Status  |
| --------------- | ----------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------- | ------- |
| Subscription    | LLD 5.1     | INCOMPLETE, ACTIVE, PAST_DUE, CANCELING, EXPIRED, REFUNDED, DISPUTED         | GRACE_EXPIRE, PERIOD_END_EXPIRE, RENEWAL_CHARGE conditional | BLOCKED |
| Messaging order | LLD 5.2     | HELD -> ACTIVE -> COMPLETED; HELD -> REFUNDED                                | MESSAGING_REPLY_TIMEOUT, MESSAGING_COMPLETE                 | BLOCKED |
| Custom request  | LLD 5.2     | REQUESTED, QUOTED, ACCEPTED, DELIVERED, COMPLETED; side exits                | QUOTE_EXPIRE, DELIVERY_TIMEOUT, APPROVAL_AUTO               | BLOCKED |
| Consultation    | LLD 5.2     | BOOKED -> IN_PROGRESS -> COMPLETED; cancellation/no-show exits               | CONSULT_NOSHOW_CHECK, CONSULT_COMPLETE                      | GATED   |
| Live event      | LLD 5.2, 10 | JOINED/ACTIVE/ENDED/REVOKED_NO_FUNDS                                         | METER_TICK, EVENT_REMINDER                                  | GATED   |
| Meet request    | LLD 5.2     | REQUESTED -> ACCEPTED/DECLINED/COUNTER; meeting/issue/completion exits       | MEET_DATE_PASSED, MEET_AUTO_COMPLETE                        | GATED   |
| Report/appeal   | LLD 5.3     | OPEN -> IN_REVIEW -> ACTIONED/DISMISSED; appeal SUBMITTED -> UPHELD/REVERSED | Response-SLA monitoring only proposed                       | BLOCKED |

## 6. Background-job traceability

| Job                              | Source       | Due/action                             | Idempotency requirement              | Status          |
| -------------------------------- | ------------ | -------------------------------------- | ------------------------------------ | --------------- |
| WEBHOOK_PROCESS                  | LLD 6.3      | immediately; apply provider event      | Webhook provider/event unique key    | BLOCKED         |
| GRACE_EXPIRE                     | LLD 6.3      | graceUntil                             | grace subscription/dedicated job key | NOT_IMPLEMENTED |
| PERIOD_END_EXPIRE                | LLD 6.3      | period end                             | period-end dedupe key                | NOT_IMPLEMENTED |
| RENEWAL_CHARGE                   | LLD 6.3      | period end; conditional fallback AD-03 | subscription period key              | BLOCKED         |
| GREETING_SEND                    | LLD 6.3      | configured delay                       | greeting delivery key                | GATED           |
| MESSAGING_REPLY_TIMEOUT          | LLD 6.3      | 48h                                    | order timeout key                    | NOT_IMPLEMENTED |
| MESSAGING_COMPLETE               | LLD 6.3      | service duration after first reply     | order completion key                 | NOT_IMPLEMENTED |
| QUOTE_EXPIRE                     | LLD 6.3      | configured quote validity              | quote/order key                      | BLOCKED         |
| DELIVERY_TIMEOUT                 | LLD 6.3      | delivery date                          | order delivery key                   | NOT_IMPLEMENTED |
| APPROVAL_AUTO                    | LLD 6.3      | 72h after delivery                     | approval/order key                   | NOT_IMPLEMENTED |
| CONSULT_NOSHOW_CHECK             | LLD 6.3      | start + grace                          | booking/order key                    | GATED           |
| CONSULT_COMPLETE                 | LLD 6.3      | slot end                               | booking/order key                    | GATED           |
| EVENT_REMINDER                   | LLD 6.3      | event start minus lead                 | notify-me/event key                  | GATED           |
| METER_TICK                       | LLD 6.3/10.4 | every 60 seconds                       | meter participant/minute key         | GATED           |
| MEET_DATE_PASSED                 | LLD 6.3      | meeting date                           | meet/order key                       | GATED           |
| MEET_AUTO_COMPLETE               | LLD 6.3      | 72h after date                         | meet/order key                       | GATED           |
| REFERRAL_RELEASE                 | LLD 6.3/11.5 | 7 days after qualification             | referral/user reward key             | GATED           |
| EARNING_SETTLE                   | LLD 6.3      | lot availableAt                        | settle lot key                       | BLOCKED         |
| PAYOUT_RUN                       | LLD 6.3      | first of month                         | payout period key                    | BLOCKED         |
| RECONCILE_LEDGER / RECONCILE_PSP | LLD 6.3      | nightly/daily                          | reconciliation job dedupe key        | BLOCKED         |
| MEDIA_PROCESS                    | LLD 6.3/9    | immediately after upload               | media asset key                      | NOT_IMPLEMENTED |
| CLEANUP                          | LLD 6.3      | daily                                  | cleanup run key                      | NOT_IMPLEMENTED |

## 7. API contract traceability

| Route group                                                              | Source        | Auth / behavior                                            | Status                  |
| ------------------------------------------------------------------------ | ------------- | ---------------------------------------------------------- | ----------------------- |
| `/v1/auth/*`, `/v1/me*`                                                  | LLD 12.1      | Auth/session; owner-scoped creator application/status      | PARTIAL                 |
| `/v1/creators*`, `/v1/activity`, `/v1/referrals*`                        | LLD 12.2      | Anon browse/User discovery/social                          | GATED WHERE P1          |
| `/v1/posts*`, `/v1/media*`, `/v1/creator/posts*`                         | LLD 12.3      | Access policy and protected media                          | NOT_IMPLEMENTED         |
| `/v1/checkout*`, `/v1/memberships*`, `/v1/credits*`, `/v1/me/wallet*`    | LLD 12.4      | Idempotent money/membership operations                     | BLOCKED                 |
| `/v1/services*`, `/v1/orders*`, `/v1/requests*`, `/v1/meet-requests*`    | LLD 12.5      | User/Creator participant checks                            | BLOCKED/GATED           |
| `/v1/conversations*`, `/v1/bookings*`, `/v1/events*`, `/v1/sessions*`    | LLD 12.5      | Chat/call/live join and metering                           | GATED                   |
| `/v1/creator/*`                                                          | LLD 12.6      | Creator-only profile/services/events/earnings/settings     | NOT_IMPLEMENTED         |
| `/v1/reports*`, `/v1/appeals*`, `/v1/notifications*`, `/v1/push-tokens*` | LLD 12.6a     | User report/appeal/notification behavior                   | NOT_IMPLEMENTED/BLOCKED |
| `/admin/v1/*`                                                            | LLD 12.7      | Separate admin session and role matrix                     | BLOCKED                 |
| `/v1/webhooks/{provider}`                                                | LLD 7.2, 12.7 | Signature verification, deduplication and 200/400 behavior | BLOCKED                 |

## 8. Database-model and constraint traceability

| Area            | Tables / artifacts                                                                                                                                                | Critical rules                                                                                  | Status      |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ----------- |
| Identity/social | User, AuthIdentity, RefreshToken, VerificationRecord, CreatorProfile, WishlistItem, AdminUser, AdminSession, Follow, Block, RecommendationFeedback, UserFeedState | Auth and pending creator application only; remaining behavior incomplete                        | PARTIAL     |
| Membership      | MembershipPlan, Subscription, Entitlement, credit packs, Payment, Dispute                                                                                         | One active plan, one live subscription per pair, entitlement as content-access source           | DESIGN_ONLY |
| Content/media   | MediaAsset, Post, PostMedia                                                                                                                                       | 10-item, media size/duration, processing states                                                 | DESIGN_ONLY |
| Ledger          | LedgerAccount, LedgerTransaction, LedgerEntry, EarningLot, CreatorDebt, Payout                                                                                    | Zero-sum, append-only, nonnegative protected balances, BigInt sums                              | DESIGN_ONLY |
| Orders/realtime | ServiceListing, AvailabilitySlot, Booking, Order, CustomRequest, MeetRequest, LiveEvent, SessionParticipant, NotifyMe, Conversation, Message                      | No self-deal, no overlaps, live limits, active participant uniqueness                           | DESIGN_ONLY |
| Safety/admin    | Report, ModerationAction, Appeal, AuditLog, Referral                                                                                                              | Append-only audit; one appeal/action; report queues                                             | DESIGN_ONLY |
| Platform        | OutboxEvent, ScheduledJob, WebhookEvent, FeatureFlag, Notification, PushToken, IdempotencyKey                                                                     | Durable outbox/jobs, webhook/provider dedupe, 24h idempotency                                   | DESIGN_ONLY |
| SQL constraints | `constraints.sql`                                                                                                                                                 | Ledger triggers, append-only triggers, partial indexes, checks, exclusion slots, search indexes | PARTIAL     |

The separate `docs/constraints.sql` artifact is checked in but not applied by the current migration history. Migration evidence is from project migration and rollback-only local checks; this does not establish production database verification.

## 9. Cross-cutting quality requirements

| Requirement                                                                | Evidence           | Status          |
| -------------------------------------------------------------------------- | ------------------ | --------------- |
| Strict TypeScript; no unrestricted `any`; pnpm/Node pinned                 | Engineering 2, 4.2 | PARTIAL         |
| Controller -> Service -> Repository boundaries                             | Engineering 3      | PARTIAL         |
| Pure domain package; no I/O or clocks in domain                            | Engineering 3-4    | PARTIAL         |
| Import-boundary enforcement                                                | Engineering 3      | PARTIAL         |
| Architecture cycle checks                                                  | Engineering 3      | PARTIAL         |
| Ledger writes only through LedgerService                                   | Engineering 4.5    | NOT_IMPLEMENTED |
| Real PostgreSQL integration and Testcontainers                             | Engineering 6.2    | PARTIAL         |
| Domain coverage 95%; ledger/membership/payment/webhook/access coverage 90% | Engineering 6.7    | NOT_IMPLEMENTED |
| Security tests for media replay/revoke and admin wrong roles               | Engineering 6.6    | PARTIAL         |
| Structured Pino logs, redaction, OTel and metrics                          | Engineering 7      | PARTIAL         |
| Migration backward compatibility and schema/constraints drift checks       | Engineering 5.3    | PARTIAL         |
| CI eight gates pass before merge                                           | Engineering 5.4    | NOT_IMPLEMENTED |
