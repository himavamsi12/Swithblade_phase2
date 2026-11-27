import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "payload"."enum_customers_marketing_consent_source" AS ENUM('account', 'unsubscribe-link', 'staff');
  CREATE TYPE "payload"."enum_marketing_emails_audience_type" AS ENUM('all', 'groups', 'customers', 'orders');
  CREATE TYPE "payload"."enum_marketing_emails_status" AS ENUM('draft', 'sending', 'sent');
  CREATE TYPE "payload"."enum_marketing_email_recipients_status" AS ENUM('sending', 'sent', 'failed');
  CREATE TABLE "payload"."marketing_emails" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"name" varchar NOT NULL,
  	"subject" varchar NOT NULL,
  	"preview_text" varchar,
  	"heading" varchar,
  	"image_id" integer,
  	"body" varchar NOT NULL,
  	"promotion_id" integer,
  	"button_label" varchar DEFAULT 'Shop now',
  	"button_url" varchar DEFAULT '/products',
  	"audience_type" "payload"."enum_marketing_emails_audience_type" DEFAULT 'all' NOT NULL,
  	"audience_orders_placed_after" timestamp(3) with time zone,
  	"audience_orders_placed_before" timestamp(3) with time zone,
  	"audience_orders_min_orders" numeric,
  	"audience_orders_min_spend" numeric,
  	"audience_orders_no_orders_since" timestamp(3) with time zone,
  	"status" "payload"."enum_marketing_emails_status" DEFAULT 'draft' NOT NULL,
  	"stats_recipients" numeric,
  	"stats_sent" numeric,
  	"stats_failed" numeric,
  	"sent_at" timestamp(3) with time zone,
  	"sent_by_id" integer,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  CREATE TABLE "payload"."marketing_emails_rels" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"order" integer,
  	"parent_id" integer NOT NULL,
  	"path" varchar NOT NULL,
  	"customer_groups_id" integer,
  	"customers_id" integer,
  	"products_id" integer
  );
  
  CREATE TABLE "payload"."marketing_email_recipients" (
  	"id" serial PRIMARY KEY NOT NULL,
  	"message_id" integer NOT NULL,
  	"customer_id" integer,
  	"email" varchar NOT NULL,
  	"status" "payload"."enum_marketing_email_recipients_status" DEFAULT 'sending' NOT NULL,
  	"resend_id" varchar,
  	"error" varchar,
  	"sent_at" timestamp(3) with time zone,
  	"updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
  	"created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );
  
  ALTER TABLE "payload"."customers" ADD COLUMN "marketing_subscribed" boolean DEFAULT false;
  ALTER TABLE "payload"."customers" ADD COLUMN "marketing_consent_at" timestamp(3) with time zone;
  ALTER TABLE "payload"."customers" ADD COLUMN "marketing_consent_source" "payload"."enum_customers_marketing_consent_source";
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD COLUMN "marketing_emails_id" integer;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD COLUMN "marketing_email_recipients_id" integer;
  ALTER TABLE "payload"."marketing_emails" ADD CONSTRAINT "marketing_emails_image_id_media_id_fk" FOREIGN KEY ("image_id") REFERENCES "payload"."media"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."marketing_emails" ADD CONSTRAINT "marketing_emails_promotion_id_promotions_id_fk" FOREIGN KEY ("promotion_id") REFERENCES "payload"."promotions"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."marketing_emails" ADD CONSTRAINT "marketing_emails_sent_by_id_users_id_fk" FOREIGN KEY ("sent_by_id") REFERENCES "payload"."users"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."marketing_emails_rels" ADD CONSTRAINT "marketing_emails_rels_parent_fk" FOREIGN KEY ("parent_id") REFERENCES "payload"."marketing_emails"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."marketing_emails_rels" ADD CONSTRAINT "marketing_emails_rels_customer_groups_fk" FOREIGN KEY ("customer_groups_id") REFERENCES "payload"."customer_groups"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."marketing_emails_rels" ADD CONSTRAINT "marketing_emails_rels_customers_fk" FOREIGN KEY ("customers_id") REFERENCES "payload"."customers"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."marketing_emails_rels" ADD CONSTRAINT "marketing_emails_rels_products_fk" FOREIGN KEY ("products_id") REFERENCES "payload"."products"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."marketing_email_recipients" ADD CONSTRAINT "marketing_email_recipients_message_id_marketing_emails_id_fk" FOREIGN KEY ("message_id") REFERENCES "payload"."marketing_emails"("id") ON DELETE set null ON UPDATE no action;
  ALTER TABLE "payload"."marketing_email_recipients" ADD CONSTRAINT "marketing_email_recipients_customer_id_customers_id_fk" FOREIGN KEY ("customer_id") REFERENCES "payload"."customers"("id") ON DELETE set null ON UPDATE no action;
  CREATE INDEX "marketing_emails_image_idx" ON "payload"."marketing_emails" USING btree ("image_id");
  CREATE INDEX "marketing_emails_promotion_idx" ON "payload"."marketing_emails" USING btree ("promotion_id");
  CREATE INDEX "marketing_emails_status_idx" ON "payload"."marketing_emails" USING btree ("status");
  CREATE INDEX "marketing_emails_sent_by_idx" ON "payload"."marketing_emails" USING btree ("sent_by_id");
  CREATE INDEX "marketing_emails_updated_at_idx" ON "payload"."marketing_emails" USING btree ("updated_at");
  CREATE INDEX "marketing_emails_created_at_idx" ON "payload"."marketing_emails" USING btree ("created_at");
  CREATE INDEX "marketing_emails_rels_order_idx" ON "payload"."marketing_emails_rels" USING btree ("order");
  CREATE INDEX "marketing_emails_rels_parent_idx" ON "payload"."marketing_emails_rels" USING btree ("parent_id");
  CREATE INDEX "marketing_emails_rels_path_idx" ON "payload"."marketing_emails_rels" USING btree ("path");
  CREATE INDEX "marketing_emails_rels_customer_groups_id_idx" ON "payload"."marketing_emails_rels" USING btree ("customer_groups_id");
  CREATE INDEX "marketing_emails_rels_customers_id_idx" ON "payload"."marketing_emails_rels" USING btree ("customers_id");
  CREATE INDEX "marketing_emails_rels_products_id_idx" ON "payload"."marketing_emails_rels" USING btree ("products_id");
  CREATE INDEX "marketing_email_recipients_message_idx" ON "payload"."marketing_email_recipients" USING btree ("message_id");
  CREATE INDEX "marketing_email_recipients_customer_idx" ON "payload"."marketing_email_recipients" USING btree ("customer_id");
  CREATE INDEX "marketing_email_recipients_status_idx" ON "payload"."marketing_email_recipients" USING btree ("status");
  CREATE INDEX "marketing_email_recipients_updated_at_idx" ON "payload"."marketing_email_recipients" USING btree ("updated_at");
  CREATE INDEX "marketing_email_recipients_created_at_idx" ON "payload"."marketing_email_recipients" USING btree ("created_at");
  CREATE UNIQUE INDEX "message_email_idx" ON "payload"."marketing_email_recipients" USING btree ("message_id","email");
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_marketing_emails_fk" FOREIGN KEY ("marketing_emails_id") REFERENCES "payload"."marketing_emails"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload"."payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_marketing_email_recipients_fk" FOREIGN KEY ("marketing_email_recipients_id") REFERENCES "payload"."marketing_email_recipients"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "customers_marketing_marketing_subscribed_idx" ON "payload"."customers" USING btree ("marketing_subscribed");
  CREATE INDEX "payload_locked_documents_rels_marketing_emails_id_idx" ON "payload"."payload_locked_documents_rels" USING btree ("marketing_emails_id");
  CREATE INDEX "payload_locked_documents_rels_marketing_email_recipients_idx" ON "payload"."payload_locked_documents_rels" USING btree ("marketing_email_recipients_id");`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "payload"."marketing_emails" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload"."marketing_emails_rels" DISABLE ROW LEVEL SECURITY;
  ALTER TABLE "payload"."marketing_email_recipients" DISABLE ROW LEVEL SECURITY;
  DROP TABLE "payload"."marketing_emails" CASCADE;
  DROP TABLE "payload"."marketing_emails_rels" CASCADE;
  DROP TABLE "payload"."marketing_email_recipients" CASCADE;
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_marketing_emails_fk";
  
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP CONSTRAINT "payload_locked_documents_rels_marketing_email_recipients_fk";
  
  DROP INDEX "payload"."customers_marketing_marketing_subscribed_idx";
  DROP INDEX "payload"."payload_locked_documents_rels_marketing_emails_id_idx";
  DROP INDEX "payload"."payload_locked_documents_rels_marketing_email_recipients_idx";
  ALTER TABLE "payload"."customers" DROP COLUMN "marketing_subscribed";
  ALTER TABLE "payload"."customers" DROP COLUMN "marketing_consent_at";
  ALTER TABLE "payload"."customers" DROP COLUMN "marketing_consent_source";
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP COLUMN "marketing_emails_id";
  ALTER TABLE "payload"."payload_locked_documents_rels" DROP COLUMN "marketing_email_recipients_id";
  DROP TYPE "payload"."enum_customers_marketing_consent_source";
  DROP TYPE "payload"."enum_marketing_emails_audience_type";
  DROP TYPE "payload"."enum_marketing_emails_status";
  DROP TYPE "payload"."enum_marketing_email_recipients_status";`)
}
