ALTER TABLE "Workflow" ADD COLUMN "deletedAt" TIMESTAMP(3);
CREATE TABLE "TriggerEvent" (
 "id" TEXT NOT NULL, "workspaceId" TEXT NOT NULL, "workflowId" TEXT NOT NULL,
 "sourceId" TEXT NOT NULL, "eventId" TEXT NOT NULL, "input" JSONB, "admitted" BOOLEAN NOT NULL DEFAULT false, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "TriggerEvent_pkey" PRIMARY KEY ("id"),
 CONSTRAINT "TriggerEvent_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 CONSTRAINT "TriggerEvent_workflow_fkey" FOREIGN KEY ("workspaceId", "workflowId") REFERENCES "Workflow"("workspaceId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "TriggerEvent_workflowId_sourceId_eventId_key" ON "TriggerEvent"("workflowId","sourceId","eventId");
CREATE INDEX "TriggerEvent_workspaceId_idx" ON "TriggerEvent"("workspaceId");

-- Notes are retired. Take and verify a full installation backup before this upgrade.
DROP TABLE "Note";

CREATE INDEX "TriggerEvent_workflowId_admitted_createdAt_idx" ON "TriggerEvent"("workflowId","admitted","createdAt");
