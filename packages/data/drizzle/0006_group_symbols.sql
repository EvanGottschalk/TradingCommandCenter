DROP TABLE "asset_group_members" CASCADE;--> statement-breakpoint
ALTER TABLE "asset_groups" ADD COLUMN "symbols" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "asset_groups" ADD COLUMN "hidden" boolean DEFAULT false NOT NULL;