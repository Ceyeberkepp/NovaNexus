# Resumable attachments: staged activation

The application supports direct-message attachments up to 45,000,000,000 bytes using 8 MiB chunks. Group attachments are not supported. The feature is off by default. Existing small uploads remain available.

## Operator configuration

Back up PostgreSQL and confirm actual free space on the PostgreSQL volume and WAL filesystem. The quota is a logical payload reservation, not a disk-space guarantee. Allow capacity for database overhead, WAL, backups, concurrent writes and other services.

In the existing Compose environment file, set these values only for an isolated validation deployment:

```dotenv
NEXUS_RESUMABLE_UPLOADS=true
NEXUS_RESUMABLE_QUOTA_BYTES=50000000
```

The example quota is 50 MB total, for initial smoke testing only. It is deliberately insufficient for a 45 GB test. Recreate the application container with the existing deployment's Compose configuration; do not change LiveKit or network services.

## Acceptance checks

- Send a file larger than 10 MiB to an authorized direct-message recipient.
- Pause and reselect the identical file; verify previously accepted chunks are not retransmitted.
- Attempt to resume a changed file; verify the transfer rejects differing stored chunks.
- Complete and download the file from both sender and recipient accounts. Compare full SHA-256 hashes with the source.
- Verify a third account cannot download the attachment.
- Interrupt a download and confirm an HTTP range retry produces identical bytes.
- Discard an unfinished upload and verify the reservation is released.
- Verify a quota-exceeding reservation is rejected.
- Repeat at increasing sizes only after monitoring actual storage and WAL growth. Do not advertise the 45 GB ceiling as validated until a full-size transfer succeeds.

## Disable

Set NEXUS_RESUMABLE_UPLOADS=false and recreate the app container. Completed downloads remain accessible to authorized sender and recipient. Disabling new uploads does not delete existing attachment data. Pending reservations expire under the cleanup logic when new sessions are subsequently started.
