-- Non-destructive migration for Kollab Intelligent Task Dependency & Automatic Scheduling Engine

-- AlterTable: Workspace scheduling configuration
ALTER TABLE "Workspace"
  ADD COLUMN IF NOT EXISTS "projectStartDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "targetCompletionDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "scheduleRevision" INTEGER NOT NULL DEFAULT 1;

-- AlterTable: Task scheduling fields (preserving existing dueDate as user-defined deadline)
ALTER TABLE "Task"
  ADD COLUMN IF NOT EXISTS "estimatedDuration" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "plannedStartDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "plannedEndDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "actualStartDate" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "actualEndDate" TIMESTAMP(3);

-- CreateTable: TaskDependency
CREATE TABLE IF NOT EXISTS "TaskDependency" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "workspaceId" UUID NOT NULL,
  "predecessorId" UUID NOT NULL,
  "successorId" UUID NOT NULL,
  "createdById" UUID NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "TaskDependency_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "TaskDependency_no_self_check" CHECK ("predecessorId" <> "successorId")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "TaskDependency_workspaceId_predecessorId_successorId_key"
  ON "TaskDependency"("workspaceId", "predecessorId", "successorId");

CREATE INDEX IF NOT EXISTS "TaskDependency_workspaceId_idx"
  ON "TaskDependency"("workspaceId");

CREATE INDEX IF NOT EXISTS "TaskDependency_predecessorId_idx"
  ON "TaskDependency"("predecessorId");

CREATE INDEX IF NOT EXISTS "TaskDependency_successorId_idx"
  ON "TaskDependency"("successorId");

-- AddForeignKey
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TaskDependency_workspaceId_fkey') THEN
    ALTER TABLE "TaskDependency"
      ADD CONSTRAINT "TaskDependency_workspaceId_fkey"
      FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TaskDependency_predecessorId_fkey') THEN
    ALTER TABLE "TaskDependency"
      ADD CONSTRAINT "TaskDependency_predecessorId_fkey"
      FOREIGN KEY ("predecessorId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TaskDependency_successorId_fkey') THEN
    ALTER TABLE "TaskDependency"
      ADD CONSTRAINT "TaskDependency_successorId_fkey"
      FOREIGN KEY ("successorId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'TaskDependency_createdById_fkey') THEN
    ALTER TABLE "TaskDependency"
      ADD CONSTRAINT "TaskDependency_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;
