#!/bin/bash
# Disposable source and target with independent secrets, volumes and networks.
set -euo pipefail
umask 077
unset COMPOSE_FILE COMPOSE_PROFILES ARCHIVE_DIR RESTORE_SET BACKUP_RECIPIENT RESTORE_IDENTITY
export COMPOSE_PROJECT_NAME="sjrehearse-$(node -p 'crypto.randomUUID()')"
root=$(mktemp -d "$HOME/.sj-rehearse.XXXXXXXX")
browser_check="$PWD/apps/web/tests/reopen-restore.mjs"
export APP_PORT=$(node -e 'const s=require("node:net").createServer();s.listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
export APP_ORIGIN="http://localhost:$APP_PORT"
source_project=$COMPOSE_PROJECT_NAME
target_project="$source_project-target"
cleanup() {
 for project in "$source_project" "$target_project"; do
   if test -f "$root/$project/compose.yaml"; then
     (cd "$root/$project" && docker compose -p "$project" --profile ops down -v) || echo 'Check disposable cleanup' >&2
   fi
 done
 rm -rf -- "$root"
}
trap cleanup EXIT
for project in "$source_project" "$target_project"; do
 mkdir "$root/$project"
 git ls-files -co --exclude-standard -z -- apps/web ops Dockerfile .dockerignore compose.yaml package.json pnpm-workspace.yaml pnpm-lock.yaml |
   tar --null -T - -cf - | (umask 022; tar xf - -C "$root/$project")
 (cd "$root/$project"; umask 022; node ops/secrets.mjs; node ops/ops-secrets.mjs)
done
cd "$root/$source_project"
sql() { docker compose exec -T db psql -X -U postgres -d stitch -Atq -v ON_ERROR_STOP=1 "$@"; }
job() { docker compose run --no-deps --rm -T "$@"; }
refuse() { if "$@"; then echo 'Expected a refusal' >&2; exit 1; fi; }
docker compose build migrate app backup
docker compose up -d --wait db media
# Trim only the disposable container's journal to model installed releases.
migrate_to() {
job -e STITCH_TEST_MIGRATIONS="$1" migrate node --input-type=module <<'JS'
import fs from "node:fs";
import pg from "pg";
import {connection} from "./src/server/config.ts";
import {migrate} from "drizzle-orm/node-postgres/migrator";
import {drizzle} from "drizzle-orm/node-postgres";
const path="drizzle/meta/_journal.json";
const journal=JSON.parse(fs.readFileSync(path));
journal.entries=journal.entries.slice(0,Number(process.env.STITCH_TEST_MIGRATIONS));
fs.writeFileSync(path,JSON.stringify(journal));
const client=new pg.Client(connection("stitch_migrate"));
await client.connect();
try{await migrate(drizzle(client),{migrationsFolder:"drizzle"})}finally{await client.end()}
JS
test "$(sql -c 'select version from foundation_version')" = "${2:-$1}"
}
migrate_to 2
job owner
sql <<'SQL'
UPDATE workspace SET studio='Test studio',tailor='Test owner',unit='cm',onboarded=true,version=2,saved=now();
INSERT INTO receipt SELECT workspace,actor,gen_random_uuid(),'synthetic','complete',2 FROM owner;
SET ROLE stitch_app;
INSERT INTO "user"(id,name,email) VALUES('second','Owner','second@example.test');
INSERT INTO account(id,account_id,user_id,provider_id,updated_at) VALUES('second','second','second','credential',now());
SQL
snapshot() {
 sql -c 'select md5(string_agg(w::text || o::text || u::text, $$;$$ order by w.id)) from workspace w join owner o on o.workspace=w.id join "user" u on u.id=o.actor'
}
before=$(sql -c "select md5(string_agg(id::text||coalesce(unit,'')||version::text,';' order by id)) from workspace")
# Exercise a populated v4 upgrade, preserving the old receipt format.
migrate_to 4
migrate_to 5
# Exercise the actual runtime codecs and leave an unrelated uncommitted
# object in the source. Listing this bucket instead of using SQL would leak it.
photo=$(job app bun --eval '
import sharp from "sharp";
import {sanitise} from "./src/server/media/images.ts";
import {upload} from "./src/server/media/objects.ts";
const input=await sharp({create:{width:2400,height:1200,channels:3,background:"navy"}})
 .withExif({IFD3:{GPSLatitudeRef:"N",GPSLatitude:"1/1 2/1 3/1"}}).withMetadata({orientation:6}).jpeg().toBuffer();
if(!(await sharp(input).metadata()).exif)throw Error("Missing EXIF fixture");
const image=await sanitise(input,"image/jpeg");
if(!image||image.width!==1024||image.height!==2048)throw Error("Orientation failed");
const object=crypto.randomUUID(),later=crypto.randomUUID(),legacy=crypto.randomUUID();
const eraseWearer=crypto.randomUUID(),eraseContact=crypto.randomUUID();
for(const key of [object,later,legacy,eraseWearer,eraseContact,crypto.randomUUID()])await upload({...image,object:key},image.data);
console.log(object,image.bytes,image.checksum,later,legacy,eraseWearer,eraseContact)')
read -r key bytes checksum later legacy erase_wearer_key erase_contact_key <<<"$photo"
sql -v key="$legacy" -v bytes="$bytes" -v checksum="$checksum" <<'SQL'
SELECT actor,workspace,gen_random_uuid() AS contact,gen_random_uuid() AS wearer,gen_random_uuid() AS photo FROM owner WHERE actor<>'second' \gset
INSERT INTO person(workspace,id,contact,root,name,phone,digits,address,email,whatsapp,preferences,instructions,minor)
VALUES (:'workspace',:'contact',null,true,'Meena','555 4321','5554321','','','','','','f'),
(:'workspace',:'wearer',:'contact',false,'Priya','','','','','','','','f');
INSERT INTO photo_consent(workspace,id,subject,actor,capture,revision) VALUES (:'workspace',:'photo',:'wearer',:'actor',true,1);
INSERT INTO attachment(workspace,id,subject,object,bytes,checksum,mime,width,height)
VALUES (:'workspace',:'photo',:'wearer',:'key',:'bytes',:'checksum','image/webp',1024,2048);
SQL
migrate_to 6
sql -v key="$key" -v bytes="$bytes" -v checksum="$checksum" <<'SQL'
BEGIN;
SELECT o.actor,o.workspace,p.contact,p.id as wearer,gen_random_uuid() as photo,gen_random_uuid() as job,gen_random_uuid() as piece FROM owner o JOIN person p USING(workspace) WHERE p.name='Priya' \gset
INSERT INTO work_order(workspace,id,contact,booking,booked,version) VALUES(:'workspace',:'job',:'contact','2026-12-25',now(),1);
INSERT INTO order_item(workspace,id,order_id,contact,wearer,job,custom,delivery,occasion,design,fit,cloth,instructions,notes)
VALUES(:'workspace',:'piece',:'job',:'contact',:'wearer','Churidar','','2027-01-03','','','','','','Private');
INSERT INTO item_event(workspace,item,version,action) VALUES(:'workspace',:'piece',1,'book');
INSERT INTO photo_consent(workspace,id,subject,actor,capture,revision) VALUES (:'workspace',:'photo',:'wearer',:'actor',true,1);
INSERT INTO attachment(workspace,id,subject,item,object,bytes,checksum,mime,width,height)
VALUES (:'workspace',:'photo',:'wearer',:'piece',:'key',:'bytes',:'checksum','image/webp',1024,2048);
COMMIT;
SQL
migrate_to 7
sql <<'SQL'
BEGIN;
SELECT actor,workspace,gen_random_uuid() as draft,gen_random_uuid() as piece FROM owner WHERE actor<>'second' \gset
UPDATE work_order SET version=2 WHERE workspace=:'workspace';
UPDATE order_item SET hold='Waiting for cloth' WHERE workspace=:'workspace';
INSERT INTO item_event(workspace,item,version,action,reason)
 SELECT workspace,id,2,'hold',hold FROM order_item WHERE workspace=:'workspace';
INSERT INTO work_order(workspace,id,version) VALUES(:'workspace',:'draft',1);
INSERT INTO order_item(workspace,id,order_id,job,custom,occasion,design,fit,cloth,instructions,notes)
 VALUES(:'workspace',:'piece',:'draft','','','','','','','','Unassigned draft');
INSERT INTO item_event(workspace,item,version,action) VALUES(:'workspace',:'piece',1,'draft');
INSERT INTO receipt(workspace,actor,command,operation,fingerprint,version,resource)
 VALUES(:'workspace',:'actor',gen_random_uuid(),'order:draft','synthetic',1,:'draft');
COMMIT;
SQL
# Compare the complete T006 rows, excluding only the columns added by 0007.
legacy_orders() {
 sql -c "select md5(string_agg(o::text || (to_jsonb(i)-'position'-'quantity'-'set_no')::text ||
   (to_jsonb(e)-'quantity')::text || coalesce(a::text,'') || coalesce(r::text,''), ';' order by i.id,e.version,r.command))
 from work_order o join order_item i on (i.workspace,i.order_id)=(o.workspace,o.id)
 join item_event e on (e.workspace,e.item)=(i.workspace,i.id)
 left join attachment a on (a.workspace,a.item)=(i.workspace,i.id)
 left join receipt r on (r.workspace,r.resource)=(o.workspace,o.id)"
}
legacy_before=$(legacy_orders)
migrate_to 8
test "$legacy_before" = "$(legacy_orders)"
test "$(sql -c 'select count(*) from order_item where position=1 and quantity=1 and set_no is null')" = 2
test "$(sql -c 'select count(*) from item_event where quantity is null')" = 3
sql <<'SQL'
BEGIN;
SELECT workspace,contact,id as wearer,gen_random_uuid() AS job FROM person WHERE name='Priya' \gset
INSERT INTO work_order(workspace,id,contact,booking,booked,version) VALUES(:'workspace',:'job',:'contact','2026-12-26',now(),2);
INSERT INTO order_item(workspace,id,order_id,contact,wearer,position,quantity,set_no,job,custom,delivery,occasion,design,fit,cloth,instructions,notes,hold)
SELECT :'workspace',gen_random_uuid(),:'job',:'contact',CASE WHEN n=1 THEN :'contact'::uuid ELSE :'wearer'::uuid END,
 n,CASE WHEN n=1 THEN 2 ELSE 1 END,CASE WHEN n>1 THEN 1 END,
 (ARRAY['Saree blouse','Kurti','Straight pant'])[n],'','2027-01-04','','','','','','',CASE WHEN n=3 THEN 'Waiting for lining' END
FROM generate_series(1,3) AS n;
INSERT INTO item_event(workspace,item,version,action,quantity)
 SELECT workspace,id,1,'book',quantity FROM order_item WHERE order_id=:'job';
INSERT INTO item_event(workspace,item,version,action,quantity,reason)
 SELECT workspace,id,2,'hold',quantity,hold FROM order_item WHERE order_id=:'job' AND position=3;
COMMIT;
SQL
family_snapshot() {
 sql -c "select md5(string_agg(o::text || (to_jsonb(i)-'sample_basis_version'-'current_cut'-'progress'-'repair_of')::text || (to_jsonb(e)-'day'-'checks'-'fee'-'disposition')::text || coalesce(r::text,''), ';' order by i.id,e.version,r.command))
 from work_order o join order_item i on (i.workspace,i.order_id)=(o.workspace,o.id)
 join item_event e on (e.workspace,e.item)=(i.workspace,i.id)
 left join receipt r on (r.workspace,r.resource)=(o.workspace,o.id)"
}
price_snapshot() {
 for table in usual_rate price_quote price_line price_allocation; do
  sql -c "select count(*)||':'||md5(string_agg(t::text,';' order by t::text)) from $table t"
 done
}
pieces_before=$(family_snapshot)
migrate_to 9
test "$pieces_before" = "$(family_snapshot)"
test "$(sql -c 'select count(*) from price_quote')" = 0
test "$(sql -c "select count(*) from attachment where item is null and object='$legacy'")" = 1
test "$before" = "$(sql -c "select md5(string_agg(id::text||coalesce(unit,'')||version::text,';' order by id)) from workspace")"
# A studio already using 0008 can have an agreement and a pending addition
# on a held garment. 0009 adds checks without changing the archive layout.
sql <<'SQL'
BEGIN;
SELECT workspace,order_id,id AS item,wearer,gen_random_uuid() AS base,gen_random_uuid() AS extra
FROM order_item WHERE job='Churidar' \gset
INSERT INTO price_quote(workspace,order_id,id,version,state,added,discount,final,reason,total)
 VALUES(:'workspace',:'order_id',:'base',3,'confirmed',false,5000,67500,'Festival price',67500);
INSERT INTO price_quote(workspace,order_id,id,version,state,added,extra_for,reason,total)
 VALUES(:'workspace',:'order_id',:'extra',4,'estimate',true,:'base','',11278);
INSERT INTO price_line(workspace,order_id,quote,position,category,description,supplier,unit,thousandths,rate,amount)
 VALUES(:'workspace',:'order_id',:'base',1,'Stitching','Churidar','','piece',1000,60000,60000),
       (:'workspace',:'order_id',:'base',2,'Lining','Cotton','Tailor','piece',1000,15000,15000),
       (:'workspace',:'order_id',:'extra',1,'Accessories and decoration','Piping','Tailor','metre',1125,10025,11278);
INSERT INTO price_allocation(workspace,order_id,quote,id,item,wearer,version,quantity,amount)
 VALUES(:'workspace',:'order_id',:'base',gen_random_uuid(),:'item',:'wearer',3,1,67500),
       (:'workspace',:'order_id',:'extra',gen_random_uuid(),:'item',:'wearer',4,1,11278);
UPDATE work_order SET version=4 WHERE id=:'order_id';
COMMIT;
SQL
pieces_before=$(family_snapshot)
prices_before=$(price_snapshot)
migrate_to 10 9
check_migration_hash() {
 local expected
 expected=$(shasum -a 256 "apps/web/drizzle/$2.sql")
 test "$(sql -c "select hash from drizzle.__drizzle_migrations where created_at=$1")" = "${expected%% *}"
}
check_migration_hash 1798251019558 0008_pricing
check_migration_hash 1798260071249 0009_pricing_integrity
test "$(sql -c 'select version from foundation_version')" = 9
test "$pieces_before" = "$(family_snapshot)"
test "$prices_before" = "$(price_snapshot)"
# Pause the disposable migration after its DDL, then interrupt the connection.
# The version, journal and populated pricing history must still be at T008.
interrupted_log="$root/interrupted-migration.log"
job migrate sh -c 'printf "%s\n" "--> statement-breakpoint" "SELECT pg_sleep(15);" >>drizzle/0010_payments.sql; node src/server/migrate.ts' >"$interrupted_log" 2>&1 &
interrupted=$!
for attempt in {1..200}; do
 stopped=$(sql -c "select pg_terminate_backend(pid) from pg_stat_activity where usename='stitch_migrate' and wait_event='PgSleep'")
 test "$stopped" != t || break
 sleep 0.05
done
if wait "$interrupted"; then exit 1; fi
test "$stopped" = t
grep -Fq 'Migration connection lost.' "$interrupted_log"
test "$(sql -c 'select version from foundation_version')" = 9
test "$(sql -c "select to_regclass('payment') is null")" = t
test "$(sql -c 'select count(*) from drizzle.__drizzle_migrations')" = 10
test "$pieces_before" = "$(family_snapshot)"
test "$prices_before" = "$(price_snapshot)"
migrate_to 11 10
migrate_to 12 11
migrate_to 13 12
# Preserve a partial sitting already saved by the first T012 release.
sql <<'SQL'
BEGIN;
SELECT o.actor,p.workspace,p.id AS wearer,gen_random_uuid() AS sitting_id,gen_random_uuid() AS command
FROM person p JOIN owner o USING(workspace) WHERE p.name='Priya' \gset
INSERT INTO sitting(workspace,id,version,wearer,actor,command,day,garment,style,protocol,action,observations)
VALUES(:'workspace',:'sitting_id',1,:'wearer',:'actor',:'command','2026-12-25','Straight pant','Straight pant','measurements-v1','new','[]');
INSERT INTO receipt(workspace,actor,command,operation,fingerprint,version,resource)
VALUES(:'workspace',:'actor',:'command','body:save','synthetic prior release',1,:'sitting_id');
COMMIT;
SQL
migrate_to 15 14
# A sample captured before design tracking stays linked and readable on upgrade.
sql <<'SQL'
BEGIN;
SELECT i.workspace,i.id AS item,i.contact,i.wearer,o.actor,gen_random_uuid() AS article,gen_random_uuid() AS command,i.job
 FROM order_item i JOIN owner o USING(workspace) WHERE i.job='Straight pant' LIMIT 1 \gset
INSERT INTO customer_property(workspace,item,contact,wearer,id,owner,kind,tag,received,condition,returned,outcome,version)
 VALUES (:'workspace',:'item',:'contact',:'wearer',:'article',:'contact','Sample garment','Legacy sample','2026-12-25','Intact','2026-12-25','Clean',1);
INSERT INTO sample_revision(workspace,item,wearer,article,version,actor,command,day,job,custom,protocol,action,assessment,observations,proposals)
 VALUES (:'workspace',:'item',:'wearer',:'article',1,:'actor',:'command','2026-12-25',:'job','','measurements-v1','assess',
 '{"fits":"Unknown","comparable":false,"condition":"Intact","style":"","closure":"","stretch":"","alterations":"","laundering":"","damage":"","instructions":"Earlier assessment"}','[]','[]');
INSERT INTO receipt(workspace,actor,command,operation,fingerprint,version,resource)
 VALUES (:'workspace',:'actor',:'command','sample:save','synthetic prior release',1,:'article');
COMMIT;
SQL
legacy_sample() {
 sql -c "select (to_jsonb(s)-'basis_version'-'replacement')::text from sample_revision s
  join customer_property a on (a.workspace,a.id)=(s.workspace,s.article) where a.tag='Legacy sample'"
}
legacy_sample_before=$(legacy_sample)
test -n "$legacy_sample_before"
migrate_to 16 15
migrate_to 17 16
preparation_v16=$(sql -c "select md5(string_agg(p::text,';' order by p.item,p.version)) from preparation p")
sitting_before=$(sql -c 'select s::text from sitting s')
migrate_to 18 17
property_v17=$(sql -c "select md5(string_agg(a::text,';' order by a.id)) from customer_property a")
migrate_to 19 18
items_v18=$(sql -c "select md5(string_agg((to_jsonb(i)-'progress'-'repair_of')::text,';' order by i.id)) from order_item i")
events_v18=$(sql -c "select md5(string_agg((to_jsonb(e)-'day'-'checks'-'fee'-'disposition')::text,';' order by e.item,e.version)) from item_event e")
migrate_to 20 19
migrate_to 21 20
migrate_to 22 21
workspace_v21=$(sql -c "select (to_jsonb(w))::text from workspace w order by id")
check_migration_hash 1798354029037 0019_piece_progress
migrate_to 23 22
people_v22=$(sql -c "select (to_jsonb(p))::text from person p order by id")
job migrate
job migrate
test "$people_v22" = "$(sql -c "select (to_jsonb(p)-'erased')::text from person p order by id")"
test "$workspace_v21" = "$(sql -c "select (to_jsonb(w)-'weekly_capacity'-'delivery_buffer_days')::text from workspace w order by id")"
test "$(sql -c 'select bool_and(weekly_capacity is null and delivery_buffer_days=0) from workspace')" = t
test "$items_v18" = "$(sql -c "select md5(string_agg((to_jsonb(i)-'progress'-'repair_of')::text,';' order by i.id)) from order_item i")"
test "$events_v18" = "$(sql -c "select md5(string_agg((to_jsonb(e)-'day'-'checks'-'fee'-'disposition')::text,';' order by e.item,e.version)) from item_event e")"
test "$(sql -c 'select count(*) from order_item where progress is not null or repair_of is not null')" = 0
check_migration_hash 1798354029038 0020_progress_integrity
check_migration_hash 1798361174917 0021_fitting_and_repeat
check_migration_hash 1798373233424 0022_overview_planning
test "$property_v17" = "$(sql -c "select md5(string_agg(a::text,';' order by a.id)) from customer_property a")"
check_migration_hash 1798345288395 0018_studio_cloth
check_migration_hash 1798278098130 0011_property
check_migration_hash 1798264016273 0010_payments
test "$(sql -c 'select version from foundation_version where piece_integrity_ready() and fitting_integrity_ready() and privacy_recovery_ready()')" = 23
test "$preparation_v16" = "$(sql -c "select md5(string_agg(p::text,';' order by p.item,p.version)) from preparation p")"
test "$(sql -c 'select count(*) from garment_cut')" = 0
check_migration_hash 1798288700658 0012_sitting
check_migration_hash 1798290000000 0013_sitting_history
check_migration_hash 1798295259041 0014_sample
check_migration_hash 1798302767511 0015_sample_review
check_migration_hash 1798304422722 0016_preparation
check_migration_hash 1798338007246 0017_hand_cut
test "$legacy_sample_before" = "$(legacy_sample)"
test "$(sql -c 'select count(*) from sample_revision where basis_version is null')" = 1
test "$sitting_before" = "$(sql -c 'select s::text from sitting s')"
test "$(sql -c 'select count(*) from payment')" = 0
test "$pieces_before" = "$(family_snapshot)"
test "$prices_before" = "$(price_snapshot)"
job provision-ops
job provision-ops checks-only
docker compose up -d --no-deps app
curl -fsS --retry 12 --retry-all-errors --retry-delay 1 "$APP_ORIGIN/health/ready" >/dev/null
node "$browser_check" source "$root/$source_project"
docker compose stop app
sample_snapshot() {
 sql -c "select md5(string_agg(s::text||a::text,';' order by s.article,s.version))
 from sample_revision s join customer_property a on (a.workspace,a.id)=(s.workspace,s.article)"
}
samples_before=$(sample_snapshot)
preparations() {
 sql -c "select md5(string_agg(p::text,';' order by p.item,p.version)) from preparation p"
}
cuts() {
 sql -c "select md5(string_agg(c::text||r::text||coalesce(i.current_cut::text,''),';' order by c.item,c.version))
   from garment_cut c join receipt r using(workspace,actor,command) join order_item i on (i.workspace,i.id)=(c.workspace,c.item)"
}
cuts_before=$(cuts)
test -n "$cuts_before"
test "$(sql -c 'select count(*) from garment_cut')" = 2
sql <<'SQL'
DO $$
DECLARE failed_constraint text;
BEGIN
 INSERT INTO garment_cut(workspace,id,item,wearer,preparation,basis,material,prior,reason,extra,day,version,actor,command,snapshot)
 SELECT workspace,gen_random_uuid(),item,wearer,preparation+100,basis,material,prior,reason,extra,day,version+100,actor,gen_random_uuid(),snapshot
 FROM garment_cut WHERE prior IS NOT NULL;
 RAISE EXCEPTION 'A second successor was accepted';
EXCEPTION WHEN unique_violation THEN
 GET STACKED DIAGNOSTICS failed_constraint = CONSTRAINT_NAME;
 IF failed_constraint <> 'cut_successor' THEN RAISE; END IF;
END $$;
SQL
preparations_before=$(preparations)
test -n "$preparations_before"
test -n "$samples_before"
test "$(sql -c "select count(*) from sample_revision where proposals->0->>'target'='9271000000'")" = 1
pieces_before=$(family_snapshot)
test "$(sql -c 'select count(*) from price_quote')" = 5
test "$(sql -c 'select count(*) from price_allocation where parent is not null')" = 2
# Independently exclude superseded or pending rows, without using the views.
check_prices() {
 test "$(sql -c "select array_agg(a.amount order by a.amount) from price_allocation a
   join price_quote q on (q.workspace,q.order_id,q.id)=(a.workspace,a.order_id,a.quote)
   where q.state='confirmed' and not exists (select from price_allocation n where
   (n.workspace,n.order_id,n.quote,n.parent)=(a.workspace,a.order_id,a.quote,a.id))")" = '{35000,60000,60000,65000,67500}'
 test "$(sql -c "select sum(amount) from current_share where state='confirmed'")" = 287500
 test "$(sql -c "select sum(amount) from current_share where state='estimate'")" = 11278
}
check_prices
prices_before=$(price_snapshot)
payment_snapshot() {
 sql -c "select md5(string_agg(p::text||r::text,';' order by p.version)) from payment p join receipt r using(workspace,actor,command)"
}
check_payments() {
 local expected_money='220000,45000,5000,170000'
 test "$(sql -c 'select array_agg(amount order by version) from payment')" = '{50000,-5000,10000,-5000}'
 test "$(sql -c "select count(*) from payment p
  join payment r on (p.workspace,p.order_id,p.original)=(r.workspace,r.order_id,r.id)
  where p.kind='credit' and r.kind='credit' and r.original is null
    and p.version>r.version and p.day=r.day and p.method=r.method and r.amount=10000")" = 1
 # Count only confirmed leaves. Aggregate payment facts separately.
 test "$(sql -c "with movements as (
    select workspace,order_id,sum(amount) filter(where kind in ('receipt','refund')) as cash,
      sum(amount) filter(where kind='credit') as credits from payment group by workspace,order_id
  ), prices as (
    select a.workspace,a.order_id,sum(a.amount) as charges
    from price_allocation a join price_quote q on (q.workspace,q.order_id,q.id)=(a.workspace,a.order_id,a.quote)
    where q.state='confirmed' and not exists(select from price_allocation n where
      (n.workspace,n.order_id,n.quote,n.parent)=(a.workspace,a.order_id,a.quote,a.id))
    group by a.workspace,a.order_id
  )
  select concat_ws(',',charges,cash,credits,charges-cash-credits) from prices join movements using(workspace,order_id)")" = "$expected_money"
 test "$(sql -c "select concat_ws(',',charges,received-returned,credits,charges-received+returned-credits)
    from order_money where entries=4")" = "$expected_money"
}
check_payments
payments_before=$(payment_snapshot)
receipt_totals() {
 sql -c "select operation,count(*) from receipt group by operation order by operation"
}
receipts_before=$(receipt_totals)
lifecycle_snapshot() {
 sql -c "select md5(string_agg(i::text||e::text||m::text,';' order by i.id,e.version))
   from order_item i join item_event e on (e.workspace,e.item)=(i.workspace,i.id)
   join order_money m on (m.workspace,m.order_id)=(i.workspace,i.order_id)
   where e.day is not null"
}
lifecycle_before=$(lifecycle_snapshot)
test -n "$lifecycle_before"
fitting_snapshot() {
 sql -c "select
   (select md5(string_agg(f::text,';' order by f.id)) from fitting f),
   (select md5(string_agg(r::text,';' order by r.item)) from repeat_work r),
   (select md5(string_agg(a::text,';' order by a.id)) from attachment a where a.fitting is not null)"
}
fitting_before=$(fitting_snapshot)
test "$(sql -c 'select count(*) from attachment where fitting is not null')" = 1
sql -v wearer_key="$erase_wearer_key" -v contact_key="$erase_contact_key" -v bytes="$bytes" -v checksum="$checksum" <<'SQL'
SELECT o.actor,o.workspace,p.id AS family_a,gen_random_uuid() AS family_b,
 gen_random_uuid() AS wearer_a,gen_random_uuid() AS wearer_b FROM owner o JOIN person p USING(workspace)
 WHERE o.actor<>'second' AND p.root AND p.name='Meena' \gset
INSERT INTO person(workspace,id,contact,root,name,phone,digits,address,email,whatsapp,preferences,instructions,minor)
VALUES (:'workspace',:'wearer_a',:'family_a',false,'Erase wearer test','','','','','','','',false),
       (:'workspace',:'family_b',null,true,'Erase contact test','555 7442','5557442','','','','','',false),
       (:'workspace',:'wearer_b',:'family_b',false,'Retained wearer test','','','','','','','',false);
INSERT INTO photo_consent(workspace,id,subject,actor,capture,revision)
VALUES (:'workspace',:'wearer_key',:'wearer_a',:'actor',true,1),
       (:'workspace',:'contact_key',:'family_b',:'actor',true,1);
INSERT INTO attachment(workspace,id,subject,object,bytes,checksum,mime,width,height)
VALUES (:'workspace',:'wearer_key',:'wearer_a',:'wearer_key',:'bytes',:'checksum','image/webp',1024,2048),
       (:'workspace',:'contact_key',:'family_b',:'contact_key',:'bytes',:'checksum','image/webp',1024,2048);
SQL
expected=$(snapshot)
sql <<'SQL'
INSERT INTO session(id,user_id,token,expires_at,updated_at) SELECT gen_random_uuid(),actor,gen_random_uuid(),now()+interval '1 day',now() FROM owner;
INSERT INTO recovery_code(workspace,actor,verifier,expires,used,revoked) SELECT workspace,actor,encode(sha256(gen_random_uuid()::text::bytea),'hex'),now()+interval '1 day',NULL,NULL FROM owner;
SQL
mkdir .secrets/archives
docker run --rm --entrypoint age-keygen "$source_project-backup" >"$root/key" 2>/dev/null
docker run --rm -i --entrypoint age-keygen "$source_project-backup" -y <"$root/key" >.secrets/ops/recipient
# A failed bootstrap (unmapped identity), missing policy, and restricted
# receipt visibility must never publish even an encrypted partial set.
sql -c "insert into public.\"user\"(id,name,email) values('orphan','Test','orphan@example.test')"
refuse job backup
sql -c "delete from public.\"user\" where id='orphan'; drop policy ops_read on receipt"
refuse job backup
sql -c 'create policy ops_read on receipt for select to stitch_backup,stitch_restore using(true); create policy fewer on receipt as restrictive for select to stitch_backup using(false)'
refuse job backup
sql -c 'drop policy fewer on receipt'
sql -c 'drop policy ops_read on sample_revision'
refuse job backup
job provision-ops checks-only
sql -c 'drop policy ops_read on customer_property'
refuse job backup
job provision-ops checks-only
sql -c 'drop policy ops_read on payment'
refuse job backup
job provision-ops checks-only
sql -c 'drop policy ops_read on price_allocation'
refuse job backup
job provision-ops checks-only
test -z "$(find .secrets/archives -mindepth 1 -print -quit)"
sql -c "update attachment set bytes=bytes+1"
refuse job backup
sql -c "update attachment set bytes=bytes-1"
# Pause only this disposable job between the dump and manifest. A new
# attachment committed then must appear in neither member of the pair.
sed '/^\\setenv EXPECTED_COUNTS/r /dev/stdin' ops/archive.sh > "$root/paused.sh" <<'PAUSE'
\! touch /archives/snapshot; timeout 30 bash -c 'until test -f /archives/resume; do sleep .1; done'
PAUSE
job -v "$root/paused.sh:/archive.sh:ro" backup &
copy=$!
for i in {1..200}; do test ! -f .secrets/archives/snapshot || break; sleep .1; done
test -f .secrets/archives/snapshot
sql -v later="$later" <<'SQL'
BEGIN;
SELECT gen_random_uuid() AS new_id \gset
INSERT INTO photo_consent(workspace,id,subject,actor,capture,revision)
 SELECT workspace,:'new_id',subject,actor,capture,revision FROM photo_consent
 WHERE (workspace,id) IN (SELECT workspace,id FROM attachment WHERE item IS NOT NULL AND article IS NULL AND fitting IS NULL);
INSERT INTO attachment(workspace,id,subject,object,bytes,checksum,mime,width,height)
 SELECT workspace,:'new_id',subject,:'later',bytes,checksum,mime,width,height FROM attachment WHERE item IS NOT NULL AND article IS NULL AND fitting IS NULL;
COMMIT;
SQL
touch .secrets/archives/resume
wait "$copy"
test "$(sql -c 'select count(*) from attachment')" = 7
export RESTORE_SET=$(find "$PWD/.secrets/archives" -name 'studio-*' -type d)
test -s "$RESTORE_SET/studio.age"
test -s "$RESTORE_SET/manifest.age"
test "$(find "$RESTORE_SET/objects" -type f | wc -l | tr -d ' ')" = 6
test "$(sql -c 'select count(password) from account')" = 1
# Record both later erasures using the same durable writer, scoped SQL and
# object verification as the action. Browser confirmation is tested separately.
mkdir "$root/journal" "$root/unsealed" "$root/older-journal"
docker compose cp app:/erasures/. "$root/older-journal/"
node ops/seal-erasure-journal.mjs "$root/older-journal"
chmod a+rx "$root/older-journal"
chmod a+r "$root/older-journal/.source-journal"
for object in "$erase_wearer_key" "$erase_contact_key"; do
 read -r studio subject version owner_actor <<<"$(sql -F ' ' -c "select a.workspace,a.subject,p.version,o.actor from attachment a
  join person p on (p.workspace,p.id)=(a.workspace,a.subject) join owner o on o.workspace=a.workspace where a.object='$object'")"
 intent=$(node -p 'crypto.randomUUID()')
 job -e INSTRUCTION="{\"workspace\":\"$studio\",\"subject\":\"$subject\",\"command\":\"$intent\",\"version\":$version,\"objects\":[\"$object\"]}" app bun --eval '
import { recordErasure } from "./src/server/privacy/journal.ts";
await recordErasure(JSON.parse(process.env.INSTRUCTION));'
 test "$(sql -v w="$studio" -v actor="$owner_actor" -v subject="$subject" -v version="$version" -v intent="$intent" <<'SQL'
BEGIN;
SET LOCAL ROLE stitch_app;
SET LOCAL app.workspace TO :'w';
SET LOCAL app.actor TO :'actor';
SELECT apply_person_erasure(:'subject',:'intent',:'version',:'subject'||'/'||:'version');
COMMIT;
SQL
 )" = t
 job -e OBJECT="$object" app bun --eval '
import { eraseObject } from "./src/server/media/objects.ts";
await eraseObject(process.env.OBJECT);'
 test "$(sql -v w="$studio" -v actor="$owner_actor" -v intent="$intent" <<'SQL'
BEGIN;
SET LOCAL ROLE stitch_app;
SET LOCAL app.workspace TO :'w';
SET LOCAL app.actor TO :'actor';
SELECT complete_person_erasure(:'intent');
COMMIT;
SQL
 )" = t
done
docker compose cp app:/erasures/. "$root/journal/"
node ops/seal-erasure-journal.mjs "$root/journal"
archive_digest=$(shasum -a 256 "$RESTORE_SET/SHA256SUMS" | cut -d ' ' -f1)
job app bun src/server/privacy/checkpoint.ts "$archive_digest" >"$root/current-checkpoint"
export ERASURE_CHECKPOINT="$root/current-checkpoint"
# Disposable fixture only. The host's containing directory remains private.
chmod a+rx "$root/journal" "$root/unsealed"
chmod a+r "$root/journal/"*.json "$root/journal/.source-journal"
chmod a+r "$ERASURE_CHECKPOINT"
sql -c "select json_build_object('actor',actor,'workspace',workspace,'email','owner@example.test','approval',gen_random_uuid(),'independentlyVerified',true) from owner where actor<>'second'" >.secrets/request
node -e 'const r=JSON.parse(require("fs").readFileSync(".secrets/request"));r.workspace=crypto.randomUUID();console.log(JSON.stringify(r))' >.secrets/wrong
refuse node ops/assist.mjs .secrets/refused <.secrets/wrong
node ops/assist.mjs .secrets/handoff <.secrets/request
refuse node ops/assist.mjs .secrets/replay <.secrets/request
test "$(sql -c 'select count(password) from account')" = 0
test "$(sql -c "select count(*) from session where user_id='second'")" = 1
test "$(sql -c 'select count(*) from session')" = 1
test "$(sql -c 'select count(*) from recovery_code where revoked is not null')" = 1
test "$(sql -c "select has_table_privilege('stitch_assist','workspace','SELECT') or has_table_privilege('stitch_backup','account','SELECT')")" = f
export COMPOSE_PROJECT_NAME=$target_project
cd "$root/$target_project"
docker compose build migrate restore app replay-erasures
docker compose up -d --wait db media
job migrate
job provision-ops
job -e ISOLATED_TARGET=empty-rehearsal enable-restore
docker run --rm --entrypoint age-keygen "$target_project-restore" >"$root/wrong" 2>/dev/null
export RESTORE_IDENTITY="$root/key"
RESTORE_IDENTITY="$root/wrong" refuse job restore
cp -R "$RESTORE_SET" "$root/incomplete"
mv "$root/incomplete/objects/$key.age" "$root/removed.age"
RESTORE_SET="$root/incomplete" refuse job restore
cp -R "$RESTORE_SET" "$root/corrupt-photo"
# Corrupt the first object in manifest order so this negative check can reuse
# the still-empty target. A later failure may leave earlier objects in storage.
first_object=$(basename "$(find "$RESTORE_SET/objects" -type f | LC_ALL=C sort | head -n 1)" .age)
printf x >>"$root/corrupt-photo/objects/$first_object.age"
(cd "$root/corrupt-photo"; shasum -a 256 studio.age counts.age manifest.age objects/*.age > SHA256SUMS)
RESTORE_SET="$root/corrupt-photo" refuse job restore
test "$(sql -c 'select count(*) from attachment')" = 0
cp -R "$RESTORE_SET" "$root/damaged"
printf x >>"$root/damaged/studio.age"
RESTORE_SET="$root/damaged" refuse job restore
(cd "$root/damaged"; shasum -a 256 studio.age counts.age manifest.age objects/*.age > SHA256SUMS)
RESTORE_SET="$root/damaged" refuse job restore
test "$(sql -c 'select count(*) from owner')" = 0
cp -R "$RESTORE_SET" "$root/mismatch"
printf '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0\n' | docker run --rm -i --entrypoint age "$source_project-backup" -r "$(cat "$root/$source_project/.secrets/ops/recipient")" > "$root/mismatch/counts.age"
(cd "$root/mismatch"; shasum -a 256 studio.age counts.age manifest.age objects/*.age > SHA256SUMS)
RESTORE_SET="$root/mismatch" refuse job restore
test "$(sql -c 'select count(*) from owner')" = 0
# Hold the actual restore lock until both jobs are queued. Identical dumps
# could otherwise appear serialized merely because of duplicate primary keys.
sql <<'SQL' &
BEGIN;
SELECT pg_advisory_xact_lock(3004);
DO $$
BEGIN
 FOR i IN 1..200 LOOP
   IF (SELECT count(*) FROM pg_locks WHERE locktype='advisory' AND objid=3004 AND NOT granted)=2
   THEN RETURN; END IF;
   PERFORM pg_sleep(0.05);
 END LOOP;
 RAISE EXCEPTION 'Restore jobs did not both wait for the target lock';
END $$;
COMMIT;
SQL
barrier=$!
for attempt in {1..50}; do
 if test "$(sql -c "select count(*) from pg_locks where locktype='advisory' and objid=3004 and granted")" = 1; then break; fi
 sleep 0.05
done
job restore &
first=$!
wins=0
if job restore; then wins=$((wins+1)); fi
if wait "$first"; then wins=$((wins+1)); fi
wait "$barrier"
test "$wins" = 1
refuse job restore
test "$expected" = "$(snapshot)"
check_payments
test "$payments_before" = "$(payment_snapshot)"
test "$prices_before" = "$(price_snapshot)"
test "$pieces_before" = "$(family_snapshot)"
test "$lifecycle_before" = "$(lifecycle_snapshot)"
test "$fitting_before" = "$(fitting_snapshot)"
check_prices
test "$(sql -c "select count(*) from attachment a join person p on p.id=a.subject join person f on f.id=p.contact join photo_consent c on c.id=a.id where p.name='Priya' and f.name='Meena' and c.capture and not c.sharing and a.object='$key'")" = 1
test "$(sql -c "select count(*) from work_order w join order_item i on i.order_id=w.id join item_event e on e.item=i.id join attachment a on a.item=i.id and a.subject=i.wearer where w.booked is not null and i.job='Churidar' and i.notes='Private' and e.action='book'")" = 1
test "$(sql -c "select count(*) from attachment where item is null and object='$legacy'")" = 1
job -e OBJECT="$key" -e SIZE="$bytes" -e CHECKSUM="$checksum" app bun --eval '
import sharp from "sharp";
import {download} from "./src/server/media/objects.ts";
const data=await download({object:process.env.OBJECT,bytes:Number(process.env.SIZE),checksum:process.env.CHECKSUM});
const m=await sharp(data).metadata();
if(m.width!==1024||m.height!==2048||m.exif||m.xmp||m.iptc||m.orientation)throw Error("Restored metadata or geometry");
console.log("Restored private WebP: checksum, dimensions and metadata passed")'
test "$receipts_before" = "$(receipt_totals)"
test "$(sql -c "select count(*) from receipt where operation='sample:save'")" = 7
test "$samples_before" = "$(sample_snapshot)"
test "$preparations_before" = "$(preparations)"
test "$cuts_before" = "$(cuts)"
test "$(sql -c "select count(*) from receipt where operation='prepare:save'")" = 5
test "$(sql -c "select count(*) from receipt where operation='cut:save'")" = 2
test "$(sql -c "select count(*) from receipt c join receipt r on (r.workspace,r.actor,r.command)=(c.workspace,c.actor,c.resource) where c.operation='cut:clear' and r.operation='cut:review'")" = 1
test "$sitting_before" = "$(sql -c "select s::text from sitting s where action='new' and observations='[]'::jsonb")"
test "$(sql -c 'select count(*) from account')" = 2
test "$(sql -c 'select (select count(password) from account)+(select count(*) from session)+(select count(*) from recovery_code)+(select count(*) from verification)')" = 0
test "$(sql <<'SQL'
BEGIN;
SELECT set_config('app.workspace',workspace::text,true) IS NOT NULL AS scoped FROM owner WHERE actor='second' \gset
SET LOCAL ROLE stitch_app;
SET LOCAL app.actor='second';
SELECT count(*)=1 AND bool_and(NOT onboarded AND unit IS NULL)
 AND NOT EXISTS(SELECT FROM garment_cut) AND NOT EXISTS(SELECT FROM preparation) AND NOT EXISTS(SELECT FROM sample_revision) AND NOT EXISTS(SELECT FROM sitting) AND NOT EXISTS(SELECT FROM customer_property) AND NOT EXISTS(SELECT FROM item_supply) AND NOT EXISTS(SELECT FROM payment) AND NOT EXISTS(SELECT FROM order_money)
 AND NOT EXISTS(SELECT FROM usual_rate) AND NOT EXISTS(SELECT FROM price_line)
 AND NOT EXISTS(SELECT FROM price_quote) AND NOT EXISTS(SELECT FROM price_allocation)
 AND NOT EXISTS(SELECT FROM fitting) AND NOT EXISTS(SELECT FROM repeat_work)
 AND NOT EXISTS(SELECT FROM current_quote) AND NOT EXISTS(SELECT FROM current_share)
 FROM workspace;
ROLLBACK;
SQL
)" = t
test "$(sql -c 'select privacy_recovery_ready()')" = f
export ERASED_WEARER="$(sql -c "select subject from attachment where object='$erase_wearer_key'")"
export ERASED_WEARER_PHOTO="$erase_wearer_key"
export ERASED_CONTACT="$(sql -c "select subject from attachment where object='$erase_contact_key'")"
docker compose up -d --no-deps app
curl -fsS --retry 12 --retry-all-errors --retry-delay 1 "$APP_ORIGIN/health/live" >/dev/null
node "$browser_check" closed "$root/$source_project"
ERASURE_REPLAY_DIR="$root/unsealed" refuse job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = f
ERASURE_REPLAY_DIR="$root/older-journal" refuse job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = f
test "$(sql -c "select count(*) from attachment where object in ('$erase_wearer_key','$erase_contact_key')")" = 2
export ERASURE_REPLAY_DIR="$root/journal"
node -e 'const fs=require("node:fs"); const source=JSON.parse(fs.readFileSync(process.argv[1],"utf8")); source.archive=(source.archive[0]==="0"?"1":"0")+source.archive.slice(1); console.log(JSON.stringify(source))' "$ERASURE_CHECKPOINT" > "$root/wrong-archive-checkpoint"
chmod a+r "$root/wrong-archive-checkpoint"
ERASURE_CHECKPOINT="$root/wrong-archive-checkpoint" refuse job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = f
mkdir "$root/tampered"
cp "$root/journal/.source-journal" "$root/tampered/"
chmod a+rx "$root/tampered"
ERASURE_REPLAY_DIR="$root/tampered" refuse job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = f
docker compose stop media
refuse job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = f
test "$(sql -c "select count(*) from attachment where object in ('$erase_wearer_key','$erase_contact_key')")" = 2
docker compose up -d --wait media
job -e OBJECT="$key" -e SIZE="$bytes" -e CHECKSUM="$checksum" app bun --eval '
import { download } from "./src/server/media/objects.ts";
for (let attempt=0;;attempt++) {
  try {
    await download({object:process.env.OBJECT,bytes:Number(process.env.SIZE),checksum:process.env.CHECKSUM});
    break;
  } catch (error) {
    if (attempt===9) throw error;
    await Bun.sleep(500);
  }
}'
job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = t
ERASURE_REPLAY_DIR="$root/older-journal" refuse job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = f
job replay-erasures
test "$(sql -c 'select privacy_recovery_ready()')" = t
test "$(sql -c "select count(*) from person where erased and name in ('Erased contact','Erased wearer') and phone=''")" = 2
test "$(sql -c "select count(*) from person where not erased and name in ('Meena','Retained wearer test')")" = 2
test "$(sql -c "select count(*) from attachment where object in ('$erase_wearer_key','$erase_contact_key')")" = 0
test "$fitting_before" = "$(fitting_snapshot)"
test "$cuts_before" = "$(cuts)"
check_payments
unset RESTORE_IDENTITY RESTORE_SET ERASURE_REPLAY_DIR ERASURE_CHECKPOINT
sql -c 'BEGIN; ALTER ROLE stitch_restore NOLOGIN; ALTER ROLE stitch_app LOGIN; COMMIT'
sql -c "select json_build_object('actor',actor,'workspace',workspace,'email','owner@example.test','approval',gen_random_uuid(),'independentlyVerified',true) from owner where actor<>'second'" >.secrets/request
node ops/assist.mjs .secrets/reopen <.secrets/request
docker compose up -d --no-deps app
curl -fsS --retry 12 --retry-all-errors --retry-delay 1 "$APP_ORIGIN/health/ready" >/dev/null
node "$browser_check" target "$root/$source_project"
# Exercise the redaction transaction on the full historical fixture with a
# returned article, an original cut, a re-cut and fitting history. The
# separate live and replay cases verify permanent deletion from both stores.
test "$(sql <<'SQL'
BEGIN;
SELECT p.workspace AS studio,p.id AS subject,p.version,o.actor,gen_random_uuid() AS intent
 FROM garment_cut c JOIN person p ON (p.workspace,p.id)=(c.workspace,c.wearer)
 JOIN owner o ON o.workspace=c.workspace WHERE c.prior IS NOT NULL \gset
SET LOCAL ROLE stitch_app;
SET LOCAL app.workspace TO :'studio';
SET LOCAL app.actor TO :'actor';
SELECT apply_person_erasure(:'subject',:'intent',:'version',:'subject'||'/'||:'version');
SET CONSTRAINTS ALL IMMEDIATE;
RESET ROLE;
SELECT archive_counts() IS NOT NULL AND
 (SELECT count(*) FROM garment_cut WHERE wearer=:'subject' AND NOT snapshot ? 'name')=2 AND
 NOT EXISTS(SELECT FROM fitting WHERE wearer=:'subject') AND
 NOT EXISTS(SELECT FROM attachment WHERE subject=:'subject') AND
 EXISTS(SELECT FROM order_money WHERE charges-received+returned-credits=170000);
ROLLBACK;
SQL
)" = "$(printf 't\nt')"
echo 'R10–R13, R21–R23: upgrade, scoped assistance, paired restore and erasure replay checks passed'
