// pg_get_expr deparses the reviewed policy using PostgreSQL's catalog syntax.
// Compare both predicates so a policy with the right name and an altered scope
// cannot pass readiness and hide prior payments from the balance.
const settlementScope = (table: "payment" | "receipt") =>
	`((workspace = (NULLIF(current_setting('app.workspace'::text, true), ''::text))::uuid) AND (actor = current_setting('app.actor'::text, true)) AND (EXISTS ( SELECT FROM owner WHERE (owner.workspace = ${table}.workspace))))`;

// Property and pricing both depend on the same order write access.
export const propertyAccess = `
 (select count(*) from pg_class c where c.oid in ('customer_property'::regclass,'item_supply'::regclass)
 and relrowsecurity and relforcerowsecurity
 and exists(select from pg_policy where polrelid=c.oid and polname='scoped' and polcmd='*'
   and polroles=array['stitch_app'::regrole::oid] and polqual is not null and polwithcheck is not null)
 and has_table_privilege('stitch_app',c.oid,'SELECT') and has_table_privilege('stitch_app',c.oid,'INSERT')
 and not has_table_privilege('stitch_app',c.oid,'DELETE,TRUNCATE'))=2
 and has_column_privilege('stitch_app','attachment','article','INSERT')
 and (select bool_and(has_column_privilege('stitch_app','customer_property',attname,'UPDATE')=(attname in ('assessment','returned','outcome')))
 from pg_attribute where attrelid='customer_property'::regclass and attnum>0 and not attisdropped)
 and (select bool_and(has_column_privilege('stitch_app','item_supply',attname,'UPDATE')=(attname in ('provider','state')))
 from pg_attribute where attrelid='item_supply'::regclass and attnum>0 and not attisdropped)`;

// Both the migration job and runtime probe check the runtime role.
export const pricingAccess = `
 exists(select from pg_roles where rolname='stitch_app' and not rolsuper and not rolbypassrls)
 and
 (select count(*) from pg_class c where c.oid in
 ('usual_rate'::regclass,'price_quote'::regclass,'price_line'::regclass,'price_allocation'::regclass)
 and relrowsecurity and relforcerowsecurity
 and exists(select from pg_policy where polrelid=c.oid and polname='scoped' and polcmd='*'
   and polroles=array['stitch_app'::regrole::oid] and polqual is not null and polwithcheck is not null)
 and has_table_privilege('stitch_app',c.oid,'SELECT') and has_table_privilege('stitch_app',c.oid,'INSERT')
 and not has_table_privilege('stitch_app',c.oid,'DELETE,TRUNCATE')
 and (relname='usual_rate' or not has_any_column_privilege('stitch_app',c.oid,'UPDATE')))=4
 and (select count(*) from pg_class c where c.oid in ('current_share'::regclass,'current_quote'::regclass,'order_money'::regclass)
   and c.relkind='v' and 'security_invoker=true'=any(c.reloptions)
   and has_table_privilege('stitch_app',c.oid,'SELECT'))=3
 and exists(select from pg_class c where c.oid='payment'::regclass and relrowsecurity and relforcerowsecurity
 and has_table_privilege('stitch_app',c.oid,'SELECT')
 and not has_table_privilege('stitch_app',c.oid,'DELETE,TRUNCATE,TRIGGER')
 and not has_any_column_privilege('stitch_app',c.oid,'UPDATE')
 and (select bool_and(has_column_privilege('stitch_app',c.oid,col,'INSERT')=(col<>'at'))
 from unnest(array['workspace','order_id','contact','actor','id','version','command','amount','day','kind','note','method','original','at']) col))
 and has_table_privilege('stitch_app','receipt','SELECT')
 and has_table_privilege('stitch_app','receipt','INSERT')
 and not has_table_privilege('stitch_app','receipt','DELETE,TRUNCATE,TRIGGER')
 and not has_any_column_privilege('stitch_app','receipt','UPDATE')
 and (select count(*) from (values
   ('payment'::regclass,$scope$${settlementScope("payment")}$scope$),
   ('receipt'::regclass,$scope$${settlementScope("receipt")}$scope$)
 ) as expected(relation,scope)
 join pg_policy p on p.polrelid=expected.relation and p.polname='scoped'
 where p.polcmd='*' and p.polpermissive and p.polroles=array['stitch_app'::regrole::oid]
 and regexp_replace(pg_get_expr(p.polqual,p.polrelid),'[[:space:]]+',' ','g')=expected.scope
 and regexp_replace(pg_get_expr(p.polwithcheck,p.polrelid),'[[:space:]]+',' ','g')=expected.scope
 and not exists(select from pg_policy other cross join lateral unnest(other.polroles) role
   where other.polrelid=p.polrelid and other.oid<>p.oid
     and case when role=0 then true else pg_has_role('stitch_app',role,'MEMBER') end))=2
 and (select bool_and(has_column_privilege('stitch_app','usual_rate',col,'UPDATE')=(col not in ('workspace','id')))
   from unnest(array['category','description','unit','rate','version','workspace','id']) col)
 and (select count(*) from pg_trigger where tgenabled in ('O','A') and (tgrelid,tgname) in (
   ('work_order'::regclass,'guard_priced_revision'),('order_item'::regclass,'guard_priced_identity'),
   ('price_line'::regclass,'line_revision'),('price_quote'::regclass,'quote_revision'),
   ('price_allocation'::regclass,'share_revision'),('price_quote'::regclass,'price_breakdown'),
   ('price_allocation'::regclass,'conserved_share'),('order_item'::regclass,'priced_item'),
   ('price_quote'::regclass,'priced_members'),('price_allocation'::regclass,'replacement_members'),
   ('receipt'::regclass,'payment_receipt'),('payment'::regclass,'payment_revision'),('payment'::regclass,'payment_integrity')
 ))=13`;
