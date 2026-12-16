CREATE TABLE "ingest_sessions" (
	"source_id" uuid NOT NULL,
	"key" text NOT NULL,
	"last_event_at" timestamp with time zone NOT NULL,
	CONSTRAINT "ingest_sessions_source_id_key_pk" PRIMARY KEY("source_id","key")
);
--> statement-breakpoint
ALTER TABLE "ingest_sessions" ADD CONSTRAINT "ingest_sessions_source_id_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."sources"("id") ON DELETE cascade ON UPDATE no action;