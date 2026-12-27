# StitchJot · private workspace

T003 implements email/password registration, sign-in, studio onboarding, a responsive dashboard and measurement units. T004 adds recovery codes, session controls, restricted operator assistance and encrypted database recovery. T005 adds Clients, private reference photos and paired database/photo recovery. T006 adds the single-job order book. [T007](docs/implementation-plans/T007-family-order.md) adds family orders, quantities and sets. [T008](docs/implementation-plans/T008-confirm-quote.md) adds usual rates, estimates and confirmed agreements. [T009](docs/implementation-plans/T009-take-an-advance.md) records payments, refunds, credits and linked corrections. See [T009 verification](docs/implementation-plans/T009-verification.md). [T010](docs/implementation-plans/T010-customer-copy.md) adds a private text copy of a booked order. Use synthetic data only. [T008 evidence](docs/implementation-plans/T008-verification.md) · [T007 evidence](docs/implementation-plans/T007-verification.md) · [T006 plan](docs/implementation-plans/T006-single-job.md) · [T006 evidence](docs/implementation-plans/T006-verification.md) · [T005 evidence](docs/implementation-plans/T005-verification.md) · [T003 evidence](docs/implementation-plans/T003-verification.md) · [Plan](docs/implementation-plans/T003-workspace-foundation.md)

## Start a disposable workspace

Use Docker with Compose v2+ and Node 26.15.0. Run from the repository root. Choose a new project name per test stack and keep it for every command, including restart. No host database, Bun or AWS account is needed for Compose.

```sh
export COMPOSE_PROJECT_NAME=sjfoundation-t005-demo
cp .env.example .env
node ops/secrets.mjs
docker compose config --quiet
docker compose up --build -d
docker compose ps --all
curl -fsS http://localhost:3000/health/live
curl -fsS http://localhost:3000/health/ready
docker compose run --rm owner  # optional; run before self-registration for browser test fixtures
```

Wait for **live** and **ready**. Only the app is published, on loopback. If 3000 is occupied, set both APP_PORT and APP_ORIGIN in the local environment file (e.g. 3317 and http://localhost:3317). For local Chromium use localhost, not the IP. Use trusted HTTPS for WebKit and phones; secure cookies stay enabled. Open **/sign-up** to create a private workspace. Use a unique synthetic email and a password of 12–128 characters. No email or OTP is sent. A login address is not proof of mailbox ownership. Anyone who can reach the app can register a separate workspace; keep access private.

For the optional test owner, use **/sign-in** and read the local `.secrets/owner` input in a private editor. Don’t print or commit credentials. Enter your name and studio name, then confirm units. The next sign-in opens **/dashboard**. Use **/studio** to edit names and **/settings** to change units. Existing installations migrate on rebuild; prior units remain selected for confirmation.

The generator refuses to replace an existing private directory. It writes read-only files under a mode-0700 directory, mounted individually at /run/secrets by [Compose](compose.yaml). Keep the parent private. The database gets postgres, stitch_migrate and stitch_app on first boot. The migration job gets only stitch_migrate; app gets stitch_app, auth and the bucket-scoped media identity; owner gets stitch_migrate, auth and owner (JSON email/password); the storage probe gets only media; SeaweedFS also receives separate backup and restore identities. Keep these files with their matching volumes. Never regenerate credentials as a restart procedure.

The owner job never runs automatically. A repeat is refused. If setup was interrupted, privately verify the single unmapped identity in PostgreSQL against the original input and confirm no owner exists. Only then use `docker compose run --rm -e RESUME_ID owner` with RESUME_ID exported as that stable user ID. Resume rechecks the email and password and never changes credentials. Investigate inconsistent partial accounts rather than adopting them.

## Clients and reference photos

**Upgrading a T004 workspace:** preserve the existing secrets and volumes. Run `node ops/media-secrets.mjs` once before rebuilding to add the two missing storage credentials. Recreate the media service so it loads the new identities. Migrate, refresh existing operations grants with `docker compose run --rm --no-deps provision-ops checks-only`, rebuild backup/restore and follow the [paired recovery runbook](docs/implementation-plans/T004-operations.md#encrypted-backup). A fresh installation already generates the storage credentials.

Open **Clients → New client**. A contact is also a wearer. Use **Add wearer** for another person on the same number. Search by either name or part of the number, then choose the wearer explicitly. Results show up to 20 contacts per page and keep each family together. Contact edits apply to the family; preferences, instructions and photos belong to the named person. Archive hides the family without erasing anything. Choose **Archived → Restore contact** to bring it back.

Save the wearer before adding a private photo. Confirm permission for that person before capture. No sharing or photos of flagged minors. Choose a single JPEG, PNG or WebP (≤10 MiB, ≤25 megapixels). Only the reoriented, metadata-free WebP (≤2,048 px, ≤2 MiB) is kept. Storage downtime does not prevent saving a wearer. Check an interrupted save before retrying; reload loses unsaved input. A change to an eligible wearer keeps the selected file on screen but requires fresh permission. If the wearer becomes ineligible, capture closes and the preview is cleared. For a technical error, use the displayed reference to find the matching diagnostic without copying client details. **Stop attempt** checks for a committed result and prevents a late write if one has not committed. Abandoned objects are fenced and swept after upload attempts; failures remain retryable on subsequent uploads.

## Orders

Search **Orders** by wearer, contact, part of a phone number or work name. Filter by Drafts, Booked or On hold. Held orders remain booked.

Start in **Orders → New order** or choose **New order** beside the wearer’s name on their profile. Check the shared contact and the individual wearer. Save a draft even if the customer has not chosen dates. To make a promise, enter the job and dates, choose **Review booking**, then **Book order**. A trial is optional. No measurements or pattern are needed. Use **Edit draft** to continue an unfinished job or **Review booking** directly on a complete draft. Open **Design, fit and notes** for the occasion, cloth source, instructions and private notes. For a saved job with a wearer, **Add photo** asks for permission before capture. A photo stays with its original wearer if the job is reassigned.

Use **Put on hold** with a reason to pause work. The job remains booked. You can update details and resume without changing the promised date. **Check and retry** reconciles an interrupted operation. Only the open screen retains unsaved input.

For a family, choose **Add item** or **Copy item** in the editor or on a saved item. Switch garments with **All items**. Check the wearer on every piece. A copy starts at one with the work, design, wearer and proposed dates. Fit, private notes, instructions, holds, set membership and photos stay on the original. On the kurti, choose **Group into a set → Start Set 1**. Choose **Add to Set 1** to enter a pant or dupatta. To include an existing item, choose **Set 1** on that item instead. A booked set needs at least two individual items. Select a numbered row in review to correct it. On the saved order, select a row to jump to its details, then **Back to items** to return to the same row. Review all dates before booking. Adding work after booking requires **Review additions → Confirm additions**.

For identical pieces set **Quantity** before booking. Once saved, choose **Split off one**, check the counts, then choose **Confirm split** to manage a separate piece. A quantity of three becomes two and one. Repeat to separate all three. Until split, changes apply to the entire quantity. Both rows retain the existing promise and any hold. References remain on the original. Split before details diverge or cloth is cut.

## Rates and quotes

Choose **Orders → Usual rates** to save a named starting price per piece, metre or other unit. On a saved draft or booking, select a numbered garment or service with a wearer and choose **Quote item**. For one shared price choose **Quote Set 1** on a member of that set. Enter a share for each piece or choose **Divide equally**. The shares must add up to the final price.

For a simple blouse, type the stitching price or choose a saved rate. Search by name if you have several. Adjusting this quote leaves the usual rate alone. Changing a usual rate leaves saved quotes alone.

- Open **Charge details** to check the quantity and unit or set a fixed amount for the whole charge.
- Use **Add charge** and choose a category for lining or other work. Choose who supplies each material. Customer supplies carry no charge. Add labour separately.
- Open **Discount or final price** to negotiate. A final price requires a reason and replaces the discounted total.
- **Save estimate** keeps unfinished work. Reopen with **Edit estimate**. Booking and price confirmation are separate.
- After booking, choose **Review price** and check the wearer, charges and any set shares. Use **Edit** beside a charge to correct it. Choose **Confirm price** only when the customer agrees.

Confirmed prices stay fixed. Use **Quote additional work** on the relevant item for an extra charge. A copy starts unpriced. Before splitting, finish or discard any pending estimate on that item. A split preserves the agreed total, including additional work. Each wearer’s agreed amount covers her own items. Confirming a price never records money.

## Take an advance

Open the booking in **Orders**. Check the contact, wearer, order number and earlier entries. For a booking made before T009, check your notebook or UPI history too. The upgrade starts with no payment records. Record any earlier receipts with their actual dates before relying on the balance.

- Choose **Record payment** after receiving an advance, instalment or final payment. Enter the amount in rupees, choose Cash, UPI or Other and confirm the shop date. For ₹500 choose **Review entry → I received ₹500**. Choose **Use balance** only when you have received the full amount shown. This shortcut appears for a fully priced order with money due. The app never sends or verifies a transfer.
- A price can be missing and a garment can be on hold. **Whole order** covers everyone on this booking. An estimate never increases the agreed amount. While prices are open, the difference applies only to confirmed work. Check the full history before collecting again.
- Choose **Record refund** after returning money. Use **Give credit** for an agreed reduction without handing money back. A credit can reduce the price even after payment. Any surplus stays visible.
- Open **Payment history → Correct** beside a mistaken entry. Enter how much to undo and why, or choose **Undo all** and give a reason. Check how much will remain on that entry. To replace ₹500 with ₹450, undo ₹500, wait for confirmation, then record ₹450 separately. The original, its date and the correction remain visible.
- On interruption, choose **Check and retry** on the open form. After reload or signing back into the same workspace in the same tab, open **Orders → Check previous save**. A missing result can still be in flight. **Stop attempt** resolves a committed save or blocks a late one. Wait for the refreshed balance before collecting or entering more money.

## Share the customer copy

Open a booked order from Orders or a wearer’s history. Match the booking date and short reference, then choose **Preview customer copy** beside the whole-order balance. Review the message for the booking contact, including everyone’s work, trial and delivery dates, supplies and any amount due. Private notes and photos stay out. Some custom descriptions appear only as a general category. Discuss other details separately.

Choose **Share via…** when available and select the app and recipient on your device. Or choose **Copy text** and paste into your chosen chat. If clipboard access fails, use **Select text** and the device’s Copy command. If the order changes, choose **Prepare again** and review the new message. After an interruption, reconcile any outstanding save and prepare a fresh copy. StitchJot cannot recall an earlier message or confirm its delivery. See [software coverage](docs/implementation-plans/T010-verification.md).

T010 uses the T009 schema unchanged. Rebuild the app after verifying the journal on an existing T009 installation.

### Capture a sitting

Open **Body measurements** on a wearer profile or the selected order piece. Choose **New sitting**, check the date and garment, then select a tape path. Take each repeat with the tape repositioned. Save partial work at any stage. **Continue sitting** adds observations or finishes a repeat. **Correct reading** supersedes the selected observation and keeps the earlier revision. A later visit starts a new sitting. See [T012 verification](docs/implementation-plans/T012-verification.md).

### Copy a finished sample

On a booked single piece, choose **Customer property → Receive article → Sample garment**. Select the owner and give this intake a tag. Open **Sample measurements** beside Body measurements, check the receipt, then choose **Assess sample**. Record fit, condition and instructions. Save partial work and use **Record readings** to add or finish a repeat. A fresh assessment starts a separate set. Use **Correct reading** at the same mark or **Retake at a different mark** to replace the old mark. Both keep the earlier reading in history. Use **Update assessment** to finish notes and explicitly keep compatible readings.

Choose **Propose target** on a confirmed dimension. Select **As measured**, **Increase** or **Decrease**. Each request starts from the original finished value. A flat width alone cannot supply a round. A returned receipt stays readable under **Revision history**. Receiving the same tag again requires its own assessment. After an interruption, keep the screen open and use **Check save**. Only the pending reference survives a reload. See [T013 verification](docs/implementation-plans/T013-verification.md).

### Prepare measurements for a repeat item

Select the piece and open **Prepare measurements**. Compare two BODY sittings for its wearer, record what changed, and select eligible readings one at a time. Set the current marks and enter the intended design dimensions. Save changed marks before using **Record missing or stale readings**. The guide opens for the affected paths and returns to the same preparation. After a save, **Saved preparations** keeps its exact sources and **Prepare piece** shows the current checks. Incomplete work can be saved. An estimate and completed measurements both require separate cutting checks.

### Record a hand-drafted cut

On the selected piece, open **Review hand-drafted cut**. Resolve the listed conditions in preparation, price or Customer property. Choose the exact cloth and checked basis, verify your own markings and confirm that the required supplies are ready. Use **I cut this piece** only to record what actually happened. After an interruption, check the original cut receipt before further work. A flagged entry stays on the piece for reconciliation. **Cut history and re-cut** keeps the earlier records and offers a fresh review for a genuine re-cut.

<a id="local-upgrade-through-t011"></a>
<a id="local-upgrade-through-t012"></a>

<a id="local-upgrade-through-t013"></a>

<a id="local-upgrade-through-t014"></a>

<a id="local-upgrade-through-t015"></a>

<a id="local-upgrade-through-t016"></a>

<a id="local-upgrade-through-t017"></a>

### Local upgrade through T018

Choose the existing Compose project, preserve its secrets and volumes, stop old writers and retain a verified paired backup made with the old release. With PostgreSQL and media available, run the following from the repository root.

```sh
docker compose stop app
docker compose build migrate app backup restore
docker compose run --rm migrate
# For an installation with existing operations roles
docker compose run --rm --no-deps provision-ops checks-only
docker compose up -d --no-deps app
curl -fsS "$APP_ORIGIN/health/ready"
```

Export APP_ORIGIN to the configured local origin before the health check. For a first installation of the operations roles follow [provisioning](docs/implementation-plans/T004-operations.md#provision-once-per-cluster). Take a fresh encrypted pair and rehearse isolated recovery. Use the matching release to restore older archive formats, then migrate the isolated target.

The migrator checks all twenty-three journal entries against SQL timestamps and hashes. T012 applies [0012](apps/web/drizzle/0012_sitting.sql) over [0011](apps/web/drizzle/0011_property.sql). [0013](apps/web/drizzle/0013_sitting_history.sql) updates the sitting revision policy and moves the database to schema 13. T013 applies [0014](apps/web/drizzle/0014_sample.sql) and moves to schema 14. [0015](apps/web/drizzle/0015_sample_review.sql) adds design compatibility tracking and moves to schema 15. Sample revisions recorded before 0015 remain readable in history. Start a fresh assessment to use that intake with the current design. [0016](apps/web/drizzle/0016_preparation.sql) adds preparation revisions and moves to schema 16. [0017](apps/web/drizzle/0017_hand_cut.sql) adds hand-drafted cut history and advances to schema 17. Migration [0018](apps/web/drizzle/0018_studio_cloth.sql) separates studio stock from customer custody. Migration [0019](apps/web/drizzle/0019_piece_progress.sql) adds dated piece progress, cancellation facts and linked repair orders. Migration [0020](apps/web/drizzle/0020_progress_integrity.sql) advances to schema 20 and checks booking chronology, progress history and active set pricing. Migration [0021](apps/web/drizzle/0021_fitting_and_repeat.sql) advances to schema 21 with fitting history, repeat sources, fitting photo links and the free-fix setting. Migration [0022](apps/web/drizzle/0022_overview_planning.sql) advances to schema 22 with weekly capacity and delivery buffer settings. The `stitch-v22` archive includes these settings and keeps the attachment count last. Investigate any mismatch before resuming writes. Never edit a deployed journal to force an upgrade.

#### Local upgrade through T009

For a historical T009 or T010 checkout, use that release's migration and recovery tools. Both pricing migrations, [0008](apps/web/drizzle/0008_pricing.sql) and [0009](apps/web/drizzle/0009_pricing_integrity.sql), report archive schema 9. T009 requires both and moves the archive to schema 10. For this checkout use the [T018 upgrade](#local-upgrade-through-t018).

## Account recovery and backups

In **Settings → Security**, confirm your password and generate a sheet. Print or save as PDF on a private device, away from shared printers. The eight codes are shown once and expire after a year. Using one or replacing the sheet cancels the whole previous set. Use **Print or save as PDF** so StitchJot can check that the sheet is still valid. Switching away or two minutes of inactivity hides the codes. After a lost reply, reopen Settings in the same tab to check whether the sheet changed. Replace it if you missed the codes; they cannot be redisplayed. Review the browser list to end one session or all others while staying signed in here.

On **Sign in → Forgot password?**, enter your email, a code and a different new password twice. Save the new sheet, then sign in. All old sessions end. If the reply is interrupted, try the new password first. If it works, replace any missed codes in Settings. Otherwise try the original code again. Password recovery and Settings confirmation have separate limits of six per account and 30 per trusted source per minute, including successful requests.

No sheet or password? A new account cannot open an old studio. See [restricted assistance, key handling and isolated restore](docs/implementation-plans/T004-operations.md). Database recovery intentionally restores no usable credentials. For a disposable two-project test run `bash ops/rehearse.sh`. No production scheduling or external transfers are enabled. [T004 plan](docs/implementation-plans/T004-account-recovery-and-backup.md) · [Verification](docs/implementation-plans/T004-verification.md).

## Persistence and outage demonstration

```sh
ref=$(docker compose run --rm -T storage)
test -n "$ref" || exit 1
docker compose up -d --force-recreate
# Wait for database readiness and S3 startup; keep the original ref on failure.
docker compose run --rm -T storage bun src/server/media/check.ts "$ref"
docker compose stop media
docker compose restart app
docker compose run --rm -T storage   # expected to fail while media is down
```

In a fresh desktop browser confirm Inches, change to Centimetres and reload. Restore media with `docker compose start media`, then repeat the two storage commands with a new reference. The first phase writes 4096 random bytes and returns only an object key and SHA-256. The second reads without rewriting, checks permissions and deletes, then lists the exact prefix to verify absence. Both use private path-style http://media:8333, us-east-1, stitch-private; stitch-denied is a second empty bucket for the negative check. If verification fails retain the reference, correct storage/configuration and retry. No anonymous identity, S3 host port or browser key. Only the application serves authorised attachments.

- **Database unhealthy:** check `docker compose ps --all`, the db service and volume. PostgreSQL 18 stores its cluster under /var/lib/postgresql; DB_HOST=db, DB_PORT=5432, DB_NAME=stitch. Role setup runs only on empty volumes.
- **Migration failed:** inspect `docker compose logs migrate`, schema version, grants and matching role secrets. Apply a reviewed forward migration, not schema push. Restart with `docker compose up --build -d`. Liveness is process-only; readiness also checks connectivity, schema and policies.
- **Media unavailable:** inspect media status and the mounted identity format; retry the manual check. No change to app readiness is expected. Treat cleanup failures as unresolved until the run's own test key is removed.
- **Stop:** `docker compose down` retains volumes. Bring them back with `docker compose up -d`. Never use the volume-removal flag on data you need. Volume retention is not backup.

## HTTPS and installation

For a phone, use a hostname resolving to the host on the private network and a certificate trusted by that phone. Set APP_ORIGIN to the exact external HTTPS origin without a trailing slash and recreate the app. Example Caddy site (replace hostname; provision a valid certificate):

```caddyfile
tailor.example.org {
  reverse_proxy 127.0.0.1:3000 {
    header_up X-Real-IP {remote_host}
  }
}
```

Set TRUST_PROXY=yes only when the proxy **overwrites** that header and only trusted local processes can reach the backend. Otherwise leave it off: localhost is a shared source. Login limits are 12 attempts per account and 60 per source per minute, including successes. Never expose the development server or internal services. In Chrome on Android or Safari on iPhone, open the trusted origin, install/add to Home Screen, launch and sign in. Check background/resume, sign-out across tabs, Back, offline cold launch and Retry online. Repeat an update with an unsaved edit open. The worker caches only the offline page and waits for old tabs to close.

## Develop and verify

Use pnpm 12.23.0 and the pinned Node version. For host builds put Bun 1.5.0 on PATH as well: Vite runs on Node but Nitro launches Bun briefly for Start shell generation. Docker supplies both. The generated route tree is checked in; build regenerates it without DB access or secrets.

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm test:integration
sh ops/faults.sh
pnpm -C apps/web exec playwright install chromium
export APP_ORIGIN=http://localhost:3000  # match the running disposable stack
SJ_DISPOSABLE=1 pnpm test:browser
```

Use the frozen install in CI. Integration and fault checks create unique projects and remove only their own disposable volumes. Browser tests use the running stack and generated owner, change units and revoke test sessions. The outage test stops and restores PostgreSQL only with SJ_DISPOSABLE=1 and an exported project name beginning with sjfoundation. Allow a minute between repeated suites if throttled. For a restart between phone and desktop, run the browser script with `--grep 'phone save'`, recreate with the same volumes, then use `--grep 'desktop reopen'`.

For live source changes use `docker compose -f compose.yaml -f compose.dev.yaml up --build` instead of ordinary Compose. This runs the dev script with Linux dependencies, a source bind mount and local gateway access. Switch back with ordinary `docker compose up --build -d` before acceptance checks. Keep development and production data separate.

The [schema generator](apps/web/schema-gen.ts) uses the same Better Auth factory with a mock adapter, not runtime credentials. From the web workspace, generate auth schema with `pnpm dlx auth@1.7.32 generate --config ./schema-gen.ts --output ./src/server/auth-schema.ts -y` and SQL with `pnpm exec drizzle-kit generate --name change_name`. Inspect constraints, forced RLS, grants, journal and changes before applying. Never edit a deployed migration.
