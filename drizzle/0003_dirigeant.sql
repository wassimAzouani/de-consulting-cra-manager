ALTER TABLE "user" ADD COLUMN "is_staff" boolean DEFAULT true NOT NULL;--> statement-breakpoint
-- Un administrateur sans CRA, sans solde et sans congé n'est pas un salarié.
UPDATE "user" u SET "is_staff" = false
WHERE u."role" = 'admin' AND NOT u."tracks_cra"
  AND NOT EXISTS (SELECT 1 FROM "leave_balance" b WHERE b."user_id" = u."id")
  AND NOT EXISTS (SELECT 1 FROM "leave_request" r WHERE r."user_id" = u."id");
