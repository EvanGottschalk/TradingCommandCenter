CREATE TABLE "scores" (
	"subject" text NOT NULL,
	"timeframe" text NOT NULL,
	"ts" timestamp with time zone NOT NULL,
	"score" double precision NOT NULL,
	"confidence" double precision NOT NULL,
	"components" jsonb NOT NULL,
	"price" double precision,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scores_subject_timeframe_ts_pk" PRIMARY KEY("subject","timeframe","ts")
);
