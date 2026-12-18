# Scheduled job in DEAD state

1. Inspect `ScheduledJob.lastError`, type, payload, attempts and run history.
2. Confirm the object state still requires the operation.
3. Do not blindly rerun money or access transitions.
4. Requeue only through a reviewed idempotent job with the original dedupe key.
