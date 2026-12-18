# Webhook backlog

1. Confirm provider webhook processing is receiving signed events.
2. Inspect `WebhookEvent` and `ScheduledJob` backlog age.
3. Do not replay client success responses.
4. Resume the webhook worker; provider replay and idempotency keys must deduplicate events.
