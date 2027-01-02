ALTER TABLE "settings" ALTER COLUMN "attendance_cutoff" SET DEFAULT 570;--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "morning_deadline" SET DEFAULT 630;--> statement-breakpoint
ALTER TABLE "settings" ALTER COLUMN "closing_deadline" SET DEFAULT 1080;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "closing_closes" integer DEFAULT 1320 NOT NULL;
--> statement-breakpoint
UPDATE "settings" SET "attendance_cutoff" = 570, "morning_deadline" = 630, "closing_deadline" = 1080, "closing_closes" = 1320;
