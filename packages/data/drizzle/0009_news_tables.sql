CREATE TABLE "news_items" (
	"id" text PRIMARY KEY NOT NULL,
	"source_id" text NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"published_at" timestamp with time zone NOT NULL,
	"fetched_at" timestamp with time zone NOT NULL,
	"data" jsonb NOT NULL,
	"llm" jsonb
);
--> statement-breakpoint
CREATE TABLE "surge_events" (
	"id" text PRIMARY KEY NOT NULL,
	"symbol" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"simulated" boolean DEFAULT false NOT NULL,
	"data" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "news_items_published_idx" ON "news_items" USING btree ("published_at");--> statement-breakpoint
CREATE INDEX "surge_events_started_idx" ON "surge_events" USING btree ("started_at");