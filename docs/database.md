# Kollab database

Phase 2 uses PostgreSQL through Prisma. IDs are UUIDs, timestamps are UTC `DateTime` values, and `WorkspaceMember` is the explicit many-to-many junction between users and workspaces.

```mermaid
erDiagram
  User ||--o{ RefreshToken : owns
  User ||--o{ WorkspaceMember : joins
  Workspace ||--o{ WorkspaceMember : has
  Workspace ||--o{ Task : contains
  User ||--o{ Task : creates
  User ||--o{ Task : assigned
  Task ||--o{ Comment : has
  User ||--o{ Comment : writes
  Workspace ||--o{ WorkspaceInvitation : receives
  User ||--o{ Notification : receives
  Workspace ||--o{ ActivityLog : records
```

Important constraints include unique email, unique `(workspaceId, userId)` membership, hashed token columns, task indexes by workspace/status/position, and cascading workspace-owned records. Cross-workspace assignment must be checked in the service layer.

## Migration commands

```powershell
cd backend
npx prisma generate
npx prisma migrate dev --name phase2_auth_schema
npx prisma db seed
```

The seed is development-only and creates two sample users, one workspace, memberships, and one task. Never run migration reset against a development database without explicit approval.
