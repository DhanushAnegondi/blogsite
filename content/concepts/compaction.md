---
term: Compaction
summary: Streaming commits a few small files per micro-batch. Compaction (Delta's OPTIMIZE) reads a partition's small files, writes a few large ones and commits "remove these, add those" without changing any data, so a stream reading the table skips it.
source: DhanushAnegondi/streaming-platform:learnings/tickets/SP-062.md
---
