import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "payload"."enum_marketing_emails_kind" AS ENUM('marketing', 'service');
  ALTER TABLE "payload"."marketing_emails" ADD COLUMN "kind" "payload"."enum_marketing_emails_kind" DEFAULT 'marketing' NOT NULL;
  ALTER TABLE "payload"."marketing_emails" ADD COLUMN "audience_orders_min_spend_rupees" numeric;
  ALTER TABLE "payload"."marketing_emails" DROP COLUMN "audience_orders_min_spend";`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."marketing_emails" ADD COLUMN "audience_orders_min_spend" numeric;
  ALTER TABLE "payload"."marketing_emails" DROP COLUMN "kind";
  ALTER TABLE "payload"."marketing_emails" DROP COLUMN "audience_orders_min_spend_rupees";
  DROP TYPE "payload"."enum_marketing_emails_kind";`)
}
