---
term: Iceberg snapshot
summary: A record of an Iceberg table at one moment. A commit swaps the table's metadata pointer atomically, so nobody sees half a load, and a reader stays on the snapshot it loaded until it refreshes. Files are never edited, and old snapshots can be expired.
source: DhanushAnegondi/System-Design-DE:site/src/content/questions/idempotent-hourly-orders-load.mdx
---
