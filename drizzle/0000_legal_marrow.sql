CREATE TABLE "catalog_items" (
	"id" text PRIMARY KEY NOT NULL,
	"kind" text NOT NULL,
	"hub" text DEFAULT 'AMS' NOT NULL,
	"data" jsonb NOT NULL,
	"embedding" real[],
	"embedding_model" text,
	"active" boolean DEFAULT true NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"plan_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confidence" text,
	"times" text,
	"steps_off" text[],
	"followed_plan" text,
	"pmf" text,
	"improve" text,
	"contact_ok" boolean DEFAULT false NOT NULL,
	"email" text,
	"context" jsonb
);
--> statement-breakpoint
CREATE TABLE "item_stats" (
	"item_id" text PRIMARY KEY NOT NULL,
	"shown" integer DEFAULT 0 NOT NULL,
	"skipped" integer DEFAULT 0 NOT NULL,
	"extended" integer DEFAULT 0 NOT NULL,
	"booked" integer DEFAULT 0 NOT NULL,
	"bonus" real DEFAULT 0 NOT NULL,
	"need_delta" real DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"plan_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"type" text NOT NULL,
	"item_id" text,
	"payload" jsonb
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"hub" text DEFAULT 'AMS' NOT NULL,
	"mode" text NOT NULL,
	"arrival_flight" text,
	"departure_flight" text,
	"travel_date" text,
	"inputs" jsonb NOT NULL,
	"verdict" text,
	"city_minutes" integer,
	"item_ids" text[],
	"ranker_version" text
);
--> statement-breakpoint
ALTER TABLE "feedback" ADD CONSTRAINT "feedback_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_events" ADD CONSTRAINT "plan_events_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plan_events_plan_idx" ON "plan_events" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "plans_created_idx" ON "plans" USING btree ("created_at");