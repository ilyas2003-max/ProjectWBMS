ALTER TABLE "settings" ALTER COLUMN "attendance_cutoff" SET DEFAULT 630;--> statement-breakpoint
ALTER TABLE "staff" ADD COLUMN "designation" text;--> statement-breakpoint
ALTER TABLE "settings" DROP COLUMN "morning_deadline";
--> statement-breakpoint
UPDATE "settings" SET "attendance_cutoff" = 630;
