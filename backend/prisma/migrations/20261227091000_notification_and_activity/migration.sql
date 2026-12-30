ALTER TABLE "Notification" ADD COLUMN "href" TEXT, ADD COLUMN "dedupeKey" TEXT, ADD COLUMN "dismissedAt" TIMESTAMP(3);
CREATE UNIQUE INDEX "Notification_dedupeKey_key" ON "Notification"("dedupeKey");

ALTER TABLE "ActivityLog" ALTER COLUMN "workspaceId" DROP NOT NULL;
ALTER TABLE "ActivityLog" DROP CONSTRAINT "ActivityLog_workspaceId_fkey";
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE SET NULL ON UPDATE CASCADE;
