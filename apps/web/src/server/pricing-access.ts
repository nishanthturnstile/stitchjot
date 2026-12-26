// Both the migration job and runtime probe check the runtime role.
export const pricingAccess = `
 (select count(*) from pg_class c where c.oid in
 ('usual_rate'::regclass,'price_quote'::regclass,'price_line'::regclass,'price_allocation'::regclass)
 and relrowsecurity and relforcerowsecurity
 and exists(select from pg_policy where polrelid=c.oid and polname='scoped' and polcmd='*'
   and polroles=array['stitch_app'::regrole::oid] and polqual is not null and polwithcheck is not null)
 and has_table_privilege('stitch_app',c.oid,'SELECT') and has_table_privilege('stitch_app',c.oid,'INSERT')
 and not has_table_privilege('stitch_app',c.oid,'DELETE,TRUNCATE')
 and (relname='usual_rate' or not has_any_column_privilege('stitch_app',c.oid,'UPDATE')))=4
 and (select count(*) from pg_class c where c.oid in ('current_share'::regclass,'current_quote'::regclass)
   and c.relkind='v' and 'security_invoker=true'=any(c.reloptions)
   and has_table_privilege('stitch_app',c.oid,'SELECT'))=2
 and (select bool_and(has_column_privilege('stitch_app','usual_rate',col,'UPDATE')=(col not in ('workspace','id')))
   from unnest(array['category','description','unit','rate','version','workspace','id']) col)
 and (select count(*) from pg_trigger where tgenabled in ('O','A') and (tgrelid,tgname) in (
   ('work_order'::regclass,'guard_priced_revision'),('order_item'::regclass,'guard_priced_identity'),
   ('price_line'::regclass,'line_revision'),('price_quote'::regclass,'quote_revision'),
   ('price_allocation'::regclass,'share_revision'),('price_quote'::regclass,'price_breakdown'),
   ('price_allocation'::regclass,'conserved_share'),('order_item'::regclass,'priced_item'),
   ('price_quote'::regclass,'priced_members'),('price_allocation'::regclass,'replacement_members')
 ))=10`;
