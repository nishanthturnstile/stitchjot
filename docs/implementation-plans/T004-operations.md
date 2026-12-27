# T004–T015 · Recovery operations

[Design and evidence sources](T004-account-recovery-and-backup.md) · [Verification](T004-verification.md) · [Local setup](../../README.md)

## Before running a job

Use Node 26.15, a restricted Docker host and the matching reviewed release. Run from its root. Export the correct COMPOSE_PROJECT_NAME, inspect `docker compose ps --all` privately and confirm the database/volumes. Do not run the entire ops profile with `up`. The jobs below are one-shot commands. Docker administration is privileged: do not give a recovery operator unrestricted shell, Docker socket, database administration or direct access to application secrets. Use a controlled runner limited to the authorised job. Keep job inputs, database access, recovery handoff and independent approval records protected. Do not enable shell tracing, request/SQL body logging or CI capture of input files.

For a synthetic rehearsal from a working tree run **`bash ops/rehearse.sh`**. It creates two random projects under a private host directory, generates throwaway secrets and age identities, uses a temporary loopback-only app port for the installed Playwright Chromium browser and deletes its own projects and files. Expected negative cases print failures. Require exit zero and the final R10–R13, R21–R22 message. The Docker engine must support bind mounts under the user's home directory. This isn't a production backup.

### Provision once per cluster

The normal migration job creates schema version 17, including the restricted function, not privileged cluster roles. Drain old writers during upgrade. Preserve the original secrets and volumes. After a successful migration, the installation administrator runs:

```sh
node ops/ops-secrets.mjs
docker compose --profile ops config --quiet
docker compose run --rm --no-deps provision-ops
docker compose build backup restore
```

**Existing installation with operations roles:** run `node ops/media-secrets.mjs` to add only missing storage identities. Recreate media, migrate to version 17, rebuild both job images and run `docker compose run --rm --no-deps provision-ops checks-only` instead of recreating roles. This refreshes [count checks and scoped operations grants](../../ops/archive-checks.sql). Take and rehearse a new set. Schema 17 includes current and superseded BODY and SAMPLE observations, assessment history, linked proposals and preparation revisions and immutable linked cuts with the existing property, settlement and pricing records. The encrypted `stitch-v17` manifest requires the new layout. Restore older formats with the matching isolated release, then upgrade and take a fresh paired backup. Keep the original counts and manifests intact.

The [generator](../../ops/ops-secrets.mjs) creates a new private subdirectory, not new application keys. Do not regenerate for an existing cluster. The [provisioner](../../ops/provision.sh) uses the existing postgres credential for a single transaction. It refuses existing roles. On interruption inspect role existence and grants privately before retrying; don't overwrite credentials. No extra extensions are needed. Use matching restricted secret mounts on a managed host.

| Login | Allowed | Not supplied to the job |
| --- | --- | --- |
| stitch_assist | Execute the targeted assist function only | Auth signing key, application, migration and dump credentials |
| stitch_backup | SELECT the twenty allowlisted data tables across workspaces plus schema version | Password table, sessions, codes, private age key |
| stitch_restore | NOLOGIN by default. On the isolated target only: select/insert approved data and insert credential identifiers without password | Superuser, signing secret, password write or schema ownership |

The web role cannot run the operator function. All three roles are non-superuser without BYPASSRLS. Explicit policies grant all-studio read or load only where needed. Keep both role administration and custody of private restore keys separate from routine backups.

## If all codes are lost

A signed-in owner who knows the password can simply replace the sheet in Settings. Otherwise **stop unless a designated operator has independently verified this owner for this exact account**. The email is not verified. Email access, a studio name, an existing browser, the flag below and a successful registration are not independent evidence. There is no approved production verifier, verification method, runner or delivery channel yet. The application cannot supply that decision.

1. The authorised administrator privately matches the approved stable Better Auth user ID, workspace UUID and normalised email against the active mapping. Do not search by approximate names, create an identity, run bootstrap/resume or reassign an account. Record a new random UUID for this approval in a restricted independent register. Keep identity evidence out of StitchJot.
2. Provide a mode-0600 JSON file outside source control with exactly `actor` (stable ID), `workspace` (UUID), `email`, `approval` (UUID) and `independentlyVerified` (boolean true). Set APPROVAL_FILE and HANDOFF_FILE to absolute paths in private storage. HANDOFF_FILE must not exist. Run through the restricted runner:

   ```sh
   node ops/assist.mjs "$HANDOFF_FILE" < "$APPROVAL_FILE"
   ```

3. The [wrapper](../../ops/assist.mjs) creates a private 0600 handoff file **before** dispatch; only its verifier reaches the [job](../../apps/web/src/server/assist.ts). The function locks the exact active mapping, records approval, workspace and time, clears the password, deletes sessions, revokes previous codes and installs a single 15-minute code atomically. A wrong target or duplicate approval rolls back. No default password, login cookie, public operator endpoint or email delivery.
4. **Only after confirmed success** deliver the code privately through the approved channel. The owner uses Forgot password, chooses the password personally, saves a fresh sheet and signs in. Retire both input and handoff files securely. Never print the code to a terminal or include it in a ticket.
5. **Failure or interruption:** a file alone is not success. Withhold it. Have the administrator reconcile the opaque approval UUID and target in operator_audit against the independent register. Do not deliver a later failed attempt's file for an earlier approval. If uncertain, lost or expired, independently reauthorise with a new reference and fresh file; that operation cancels the previous challenge. Never reactivate the old password. Reconcile approvals newer than the backup before accepting further operator requests after a restore.

## Encrypted backup

Choose a protected destination directory outside the repository and database volume. On a **separate custody system** generate an age identity with `age-keygen -o "$IDENTITY_FILE"` and derive its public recipient with `age-keygen -y "$IDENTITY_FILE" > "$RECIPIENT_FILE"`. Keep the identity offline with a protected recovery copy. Transfer only the verified public recipient file to the backup host. Protect recipient integrity; a swapped public key could make the next dump unreadable to the owner.

Set BACKUP_RECIPIENT to the absolute public file path and ARCHIVE_DIR to an existing private directory. Run:

```sh
docker compose run --rm --no-deps -T backup
```

Apply the [T015 upgrade](../../README.md#local-upgrade-through-t015) before producing or accepting a `stitch-v17` set. Check journal order and hashes, scoped sample, sitting, property and payment permissions and app readiness before reopening. For a schema 16 or older set, restore with the release that produced it, then upgrade the isolated restore and create a fresh backup.

The [archive job](../../ops/archive.sh) checks database schema 17, owner mappings, receipt ownership, read policies and privileged versus visible counts for twenty-two tables including user, workspace, owner, receipt, operator audit, person, photo consent, work order, order item, item event, usual rate, price quote, price line, price allocation, payment, customer property, item supply, sitting revisions, sample revisions, preparation revisions, garment cuts and attachment. The last count remains the photo count. Command receipts and payment rows are separate records. No accounts, sessions, verification tokens, recovery codes, throttles or upload attempts. The dedicated backup identity can read objects but cannot write them. Keep both stores on encrypted storage. Compose volumes alone do not encrypt them.

The read-only repeatable-read transaction exports a snapshot for the custom-format dump and produces the sorted attachment manifest from that same transaction. The [object job](../../ops/objects.sh) fetches exactly those immutable keys, verifies bytes and SHA-256 in temporary memory, and encrypts each object with age. The encrypted manifest binds the dump and counts by digest and lists key, size, digest, photo subject and attachment. A missing or corrupt object fails the job. No bucket listing determines backup contents.

Only a renamed studio-* directory with studio.age, counts.age, manifest.age, objects/ (possibly empty) and SHA256SUMS is a candidate. Never use a .partial directory. Keep the entire set together. Independently record the checksum of SHA256SUMS, timestamp and destination. Verify provenance before restore: an outer checksum detects damage, not identity, and anyone with the public recipient can create an encrypted set.

Proposed, not enabled: daily host invocation, encrypted off-host replication, 30 daily copies and monthly timed isolated rehearsal. Alert on failed jobs, stale copies or failed rehearsal. Confirm recovery point, downtime, retention, deletion policy, key custody and off-host location before real use. Keep earlier identities until all their sets expire. No scheduling, external transfer or live restore is performed here.

## Restore in isolation

Use an isolated host or separate clean checkout with **new project name, fresh secrets including auth, separate network/volume and no app traffic**. Never reuse the source directory's secret files, public routing or volumes. Do not publish a new app yet. Use the version that produced the set. Verify provenance and compare the checksum inventory with the independently kept digest before invoking PostgreSQL tools; archives are trusted executable input.

```sh
node ops/secrets.mjs
docker compose up -d --wait db media
docker compose run --rm --build migrate
node ops/ops-secrets.mjs
docker compose run --rm --no-deps provision-ops
docker compose build restore app
docker compose run --rm --no-deps -e ISOLATED_TARGET=empty-rehearsal enable-restore
# Export RESTORE_SET (absolute directory of one trusted set) and
# RESTORE_IDENTITY (absolute protected age identity file, mounted read-only).
docker compose run --rm --no-deps -T restore
```

[Enablement](../../ops/enable-restore.sh) rejects populated databases and connected application users, locks the app role and temporarily allows the restore role. The restore job checks the ciphertext inventory and authenticates the dump and counts before loading. It acquires transaction advisory lock 3004 and checks the closed application role and empty target in the next statement on the same connection. Concurrent jobs wait and recheck after the first commit. It decrypts again through pg_restore into psql; the pipeline sends COMMIT only after success. It checks mapping cardinality, receipt ownership and both privileged and restore-role counts against the encrypted values before commit. Before commit the object job requires a fresh, empty private target bucket, compares the loaded references to the decrypted manifest, authenticates each object and checks its size and hash before upload and after read-back. A mismatch rolls back database inserts, not object writes. Keep the target closed and discard the failed disposable pair, not the source. The credential records have no usable passwords. The registration trigger runs only for stitch_app, so loading identities cannot create extra studios. A wrong key, corrupted set, nonempty target or unexpected schema is a failure. On interruption keep the target closed, inspect privately and recreate a new isolated target if uncertain. Never merge into populated data.

Before any app access, the administrator compares counts, mapping, profiles, units, setup progress, receipts, payment signs, business dates, correction links, balances and audit facts to independent expected evidence. Check every owner has a disabled credential; session, verification and recovery_code counts and non-null password count must all be zero. Validate forced policies and scoped isolation as in [the rehearsal](../../ops/rehearse.sh). Reconcile later identity disables, approvals and erasures independently. **Do not promote an older set that could undo a privacy or ownership change.** Inspect a restored reference for the right subject and absence of location metadata. This release cannot replay later person erasures (T019).

Only on the checked isolated target, remove the identity mount from further work and close restore access before allowing the app role:

```sh
unset RESTORE_IDENTITY RESTORE_SET
docker compose exec -T db psql -X -v ON_ERROR_STOP=1 -U postgres -d stitch \
  -c 'BEGIN; ALTER ROLE stitch_restore NOLOGIN; ALTER ROLE stitch_app LOGIN; COMMIT;'
docker compose up -d app
```

Keep the rehearsal private. Confirm old passwords, cookies and sheets fail, then use the independently authorised handoff above for **each** owner. Check profile, units and denial of other studios after sign-in. Only a separate authorised cutover may make restored data live. An old dump never decides which password is current. If release validation fails, keep access closed and forward-fix the matching migration/server pair rather than restoring old authentication state.
