CREATE TABLE "matches" (
	"id" serial PRIMARY KEY NOT NULL,
	"buyer_contact_id" text NOT NULL,
	"buyer_ref" text DEFAULT '' NOT NULL,
	"seller_deal_id" text NOT NULL,
	"seller_contact_id" text DEFAULT '' NOT NULL,
	"score" integer NOT NULL,
	"reasons" text DEFAULT '' NOT NULL,
	"ai_reason" text,
	"ai_confidence" text,
	"snapshot_json" text NOT NULL,
	"status" text DEFAULT 'new' NOT NULL,
	"notes" text DEFAULT '' NOT NULL,
	"handled_by" text DEFAULT '' NOT NULL,
	"hubspot_task" boolean DEFAULT false NOT NULL,
	"created_at" bigint NOT NULL,
	"updated_at" bigint NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "matches_pair" ON "matches" USING btree ("buyer_contact_id","seller_deal_id");--> statement-breakpoint
CREATE INDEX "matches_status" ON "matches" USING btree ("status");