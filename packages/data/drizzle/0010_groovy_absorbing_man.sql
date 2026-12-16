CREATE TABLE "forecast_calibrations" (
	"id" serial PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"data" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "forecast_journal" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"symbol" text NOT NULL,
	"question" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"data" jsonb NOT NULL,
	"outcome" jsonb,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "forecast_journal" ADD CONSTRAINT "forecast_journal_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "forecast_journal_user_idx" ON "forecast_journal" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "forecast_journal_status_idx" ON "forecast_journal" USING btree ("status");