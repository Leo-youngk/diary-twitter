# diary-twitter Architecture & Invariants

Local-first Twitter-style personal diary PWA built with **React 19 + Vite + TinyBase CRDT (IndexedDB) + Cloudflare Workers + D1 + Durable Objects + KV**.

## Non-Negotiable Safety Invariants

1. **Data Safety**:
   - Local TinyBase + IndexedDB writes are synchronous and never wait on network/sync.
   - `diary3_records` uses per-record CRDT CAS (`saveRecords` / `saveRecord`) with `$diaryDeleted` tombstones; never overwrite cells blindly.
   - `restoreBackup()` must run inside `withSyncPaused()` and flush `saveLocal()` so live sync can never clobber restored data or trigger republishing.
   - Service Worker updates (`src/app/swUpdate.ts`) must never auto-reload while an editor is open (`setEditorActive`) or local writes are unsynced (`hasPendingSync()`).
2. **At-Most-Once Multi-Platform Publishing (X / Substack / Threads)**:
   - Each platform owns an isolated D1 ledger (`diary3_x`, `diary3_substack`, `diary3_threads`), mirror table, cooldown key, and job lease in `worker/delivery/publish.ts`.
   - Commit `state = 'sending'` to D1 BEFORE any outbound Buffer request.
   - Ambiguous failures (timeouts, HTTP 5xx, mid-send crashes, bounded refresh cap) transition to `'unknown'` — never auto-resend.
   - Private-diary barrier: re-verify `entryType === 'thought'` and platform sync flag BEFORE resolving channels or calling Buffer on both initial send and retry.
3. **O(Δ) Scaling & Zero-Idle Cost**:
   - Never call `loadStore()` or full-table `SELECT * FROM diary3_records` in hot paths; use revision cursors (`loadRecordsSince`), targeted keys (`loadRecordsByKeys`), and the `diary3_reply_post` index.
   - Client sync uses an O(1) `dirtyKeys` outbox (`extractKeyRecord`) and O(1) `rowIsSynced` without cloning the full store.
   - Cron checks `dueJobNames(DB)` in the Worker before waking `D1Diary` DO.
4. **Deployment Safety**:
   - Never modify `account_id` in `wrangler.toml`.
   - Never migrate/delete production D1 data or post to real social accounts in tests.

## Commands

- `npm run typecheck` — TypeScript project check (`tsc -b`)
- `npm run lint` — ESLint
- `npm test` — Vitest unit, property-based & fault-injection suites
- `npm run build` — Production Worker + Client + Service Worker build
- `npm run deploy` — Deploy to Cloudflare Workers (uses `.env.local` token)
