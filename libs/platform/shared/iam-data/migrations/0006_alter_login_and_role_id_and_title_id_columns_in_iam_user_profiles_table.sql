ALTER TABLE "iam"."user_profiles" ALTER COLUMN "login" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ALTER COLUMN "role_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ALTER COLUMN "title_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "iam"."user_profiles" ADD CONSTRAINT "user_profiles_login_unique" UNIQUE("login");