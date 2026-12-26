# T011 · Receive and return customer property

[REQ-008](../core/02-requirements.md#req-008--account-for-cloth-samples-and-missing-supplies) follows REQ-003. The starting commit was `203db964d354026483cf96c55030007e3adb4419`. Both diffs were empty and the existing untracked T011 prompt was left alone.

See the [design review and subsequent verification](T011-property-design.md) for Prompt 2. The checks below describe Prompt 1.

## Plan and decisions

1. Keep the selected item from Orders or wearer history. Booking already records planned cloth source and a quote records supply responsibilities. Add actual custody and supplies to [private detail](../../apps/web/src/features/orders/Detail.tsx) without changing either plan, the ledger, delivery, hold or customer copy.
2. Save the receipt first. [Property actions](../../apps/web/src/features/orders/property/Editor.tsx) use the existing order command, receipt lookup before version checks, scoped transaction and query refresh. [Migration 0011](../../apps/web/drizzle/0011_property.sql) ties the item to its contact and wearer and restricts owners to that family. An optional [private attachment](../../apps/web/src/features/clients/reference-photo/photo.server.ts) must match the workspace, item, receipt and owner. It stays out of general galleries.
3. Exercise interrupted saves and isolation, then upgrade populated records and reopen a paired encrypted restore including the exact photo.

Book first and split quantities to one piece before recording custody or supplies. Copies start empty. An item with either history retains its contact and wearer even after return. Add another item for a different wearer. Tags are unique among outstanding articles per item, ignoring case. Reuse after return creates a new receipt, including on the same day. Held work permits returns. Archived families cannot receive new articles.

The tailor records suitability independently from possession. A suitable assessment needs both dimensions, a unit, direction, border and wash decision. Unsuitable or too narrow needs a reason. Permission and supply status can change without changing suitability. Supplies and assessments show current values. Returned receipts retain their final assessment. No measurement, fitting or cutting decision is implied.

## Software checks

Synthetic records only. Node 26.15.0, pnpm 12.23.0 and Bun 1.5.0 on PATH, Docker context `colima-stitchjot`. The first host build timed out starting prerender. The repeat with Bun on PATH passed.

- `pnpm typecheck`, `pnpm lint`, `pnpm test` (55 cases), `pnpm build` and the Compose app build passed.
- `pnpm test:integration` passed 15 cases on fresh isolated PostgreSQL. [Scope tests](../../apps/web/tests/scope.test.ts) cover duplicate commands, receipt replay after return, competing returns, invalid dates, reassignment, mismatched sessions, owners, items, photo links and workspace isolation.
- `pnpm test:browser orders.spec.ts -g 'T011|Q04,|M12:|S01:|B06:|F10:'` passed eight Chromium cases on a disposable Compose stack. [Order journeys](../../apps/web/tests/orders.spec.ts) checked keyboard submission and error focus, layout at 320, 390, 768 and 1440 px, item selection, an aborted send and lost acknowledgement with identical payloads, invalid image recovery, stale return, and a committed supply recovered after sign-in without resending. Only opaque identifiers survive reauthentication. Open form values stay in memory. Earlier booking, minor photo restrictions, family pricing, payment recovery and slip checks passed.
- `bash ops/rehearse.sh` passed the populated upgrade through 0010 to 0011, hash and refusal checks, encrypted database and object restore and [browser reopening](../../apps/web/tests/reopen-restore.mjs). The held family item retained 190 × 60 cm cloth marked too narrow for 90 cm, substitution refused, saree detachment granted, customer lining needed and zip unnecessary. Returning the sample left the saree outstanding. A second sample receipt and the first return both survived. The saree's permitted WebP loaded. The ₹2,200 agreement, ₹1,700 due and customer copy digest survived. Archive format is stitch-v11. Keep matching tools for earlier archives and refresh operations grants with `provision-ops checks-only` after migration.

Physical phone, camera, screen reader and workshop handling remain unverified. T012 is the next software step.

## Review fixes

- An intake acknowledgement locates the article by its committed order version. The browser regression holds the first acknowledgement while another tab returns and re-receives the same tag. Focus opens the original dated receipt in returned history.
- Property photos require both the article owner and the linked wearer to be eligible. The server checks them during upload, and private reads and photo acknowledgement checks respect a later minor flag. The browser regression receives an adult contact’s sample for a flagged wearer and confirms that custody still works and capture is blocked. Integration coverage checks an existing attachment before and after the wearer flag.
- The current [upgrade](../../README.md#local-upgrade-through-t011) and [recovery runbook](T004-operations.md) describe schema 11, the eighteen counts, the `stitch-v11` manifest, refreshed operations grants and use of matching releases for older sets.

The fix pass passed `pnpm typecheck`, `pnpm lint`, `pnpm test` (55), `pnpm build`, the Compose production build, `pnpm test:integration` (15) and `bash ops/rehearse.sh`. The selected Orders and viewport suite passed all 19 Chromium cases after a storage round-trip probe. The initial run passed 18 cases and timed out on an ordinary reference-photo upload during storage transfer. The full rerun passed. No migration was added or edited in this pass. The populated upgrade fixture still has no payment rows before 0011. Device and workshop evidence is unchanged.
