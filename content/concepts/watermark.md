---
term: Watermark
summary: How late a trade may arrive and still count. Spark tracks the newest event time seen and subtracts the delay. A window is final once the watermark passes its end, and in append mode its row is written once and never revised. A trade older than the watermark is dropped.
source: DhanushAnegondi/streaming-platform:learnings/tickets/SP-060.md
---
