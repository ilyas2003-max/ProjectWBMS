CREATE TYPE "public"."login_kind" AS ENUM('login', 'logout', 'wrong_pin', 'locked');--> statement-breakpoint
CREATE TABLE "login_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"staff_id" uuid NOT NULL,
	"kind" "login_kind" NOT NULL,
	"device" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "login_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "login_events" ADD CONSTRAINT "login_events_staff_id_staff_id_fk" FOREIGN KEY ("staff_id") REFERENCES "public"."staff"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "login_events_at" ON "login_events" USING btree ("at");--> statement-breakpoint
CREATE INDEX "login_events_staff" ON "login_events" USING btree ("staff_id","at");