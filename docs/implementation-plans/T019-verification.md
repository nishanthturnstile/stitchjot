# T019 · Person export, erasure and recovery

[Prompt 2 browser review](T019-browser-review.md)

**Requirement** [REQ-016](../core/02-requirements.md#req-016--recover-work-and-honour-a-privacy-request)

**Implementation baseline** `21d23eeeead068eb2bfe47cdc5fed1ce6b61d03b` (T018, schema 22). Verification uses synthetic people and disposable PostgreSQL and SeaweedFS instances.

## Owner workflow

Open a person’s profile from Clients and choose **Privacy**. The panel identifies the selected contact or linked wearer. It downloads a private JSON file with that person’s structured details, pieces, price allocations, payments they made, custody, measurement history, preparation, cuts and fittings. Permitted photos are opt-in and included as sanitised WebP bytes with neutral filenames. The export omits free text, shared bill details attributable to another person, and private identifiers for other people. Customer copies in this release are generated on request. A downloaded copy remains with its recipient.

**Archive contact** remains reversible. **Review erasure** describes who is affected and why retained facts are needed. The owner types the selected name before confirmation. A request that never reached the server can be stopped safely. If a confirmed request reaches the journal and database redaction rolls back, private workspace records pause until the owner retries from the recovery screen. If database redaction succeeds and only photo cleanup remains, the owner can resume it from **Clients** after signing back in. Erasure completes after affected photos have also been deleted and verified. A dated work record, retained anonymous relationship, financial entry or outstanding property can remain after its private details have been erased. Related surviving pieces keep their prices and have known identifying text removed from their custom work titles.

## Recovery

Migrations `0023_person_erasure.sql` and `0024_privacy_restore_gate.sql` install schema 23. Live erasure writes an opaque instruction to the dedicated journal volume independently of the paired archive. Replay checks the sealed copy against the independently captured checkpoint for the current source journal and the exact restored archive. It removes affected database facts and media, verifies surviving references and checksums, and copies the instructions to the target’s own journal. The operator checks the target before using the existing access recovery workflow. Follow the [operations runbook](T004-operations.md#encrypted-backup).

Production use still requires the owner’s decision on justified financial facts and their retention period, plus custody and independent replication of the erasure journal. The current design retains the amounts, dates, signs, allocation and correction relationships needed to reconcile orders and outstanding property. The tool can clear structured private facts and known identifiers from related text. It cannot reliably identify every indirect reference in arbitrary notes. Copies already saved or shared outside StitchJot remain outside this process.

## Verification

- All six [privacy browser cases](../../apps/web/tests/privacy.spec.ts) passed in Chromium and WebKit after the Prompt 3 fixes. They cover linked-wearer and shared-contact erasure, keyboard confirmation, cross-workspace denial, cancelled and stale confirmations, a lost confirmation after commit, recovery after sign-out during a storage outage, and a database rollback after journaling. The surviving photo and ₹700 order balance stayed available after redaction. A surviving piece’s custom work title lost the erased wearer’s name and could still be edited and reopened. In the shared browser, Escape returned focus to **Review erasure**, and confirmation fit at 320 px without horizontal scrolling.
- [The recovery rehearsal](../../ops/rehearse.sh) passed against empty and populated schemas. An encrypted pair made before both erasures was restored in isolation. The target stayed closed with an unsealed or incomplete journal, an older intact seal, a checkpoint for a different archive, and a storage interruption. An invalid replay after a successful replay closed the gate again. A valid retry kept both affected photos absent and preserved unrelated media checksums, cut and fitting history, and the balance. The synthetic historical fixture also exercised redaction of an original cut and re-cut through the scoped database operation.
- The compatibility rerun built T018 from the baseline commit, made a genuine `stitch-v22` encrypted database and photo set, restored it into schema 23, and replayed one later synthetic instruction with a checkpoint. The restored photo and identifying person fields were removed before the restore gate opened.
- Typecheck, lint, production build, 93 unit tests and 19 integration tests passed. The configured private bucket is unversioned. A separately versioned deployment, real-device browsers and assistive technology still need direct verification.
- Chromium covered 131 cases across the full sweep and dedicated fixture reruns. 129 passed. Two assertions reproduced the same failures seen on T018: the B14 check for exactly double navigation font size at 200% text zoom, and the Settings check for initial Tab focus after a forced-colors reload.
