# Kollab architecture

Kollab is a modular monolith: NestJS owns authentication, authorization, persistence, and future workspace modules; Next.js owns the App Router UI and client data providers. Prisma is exposed through one global `PrismaModule`.

Authentication uses DTO validation, `AuthService`, `JwtStrategy`, a global `JwtAuthGuard`, and an HttpOnly refresh cookie. Workspace endpoints can compose `WorkspaceMemberGuard` and `WorkspaceRoleGuard` with `@Roles(WorkspaceRole.ADMIN)`.

| Capability | ADMIN | MEMBER |
|---|---:|---:|
| View workspace | Yes | Yes |
| Create/update/assign tasks | Yes | Yes |
| Add comments | Yes | Yes |
| View activity | Yes | Yes |
| Invite/remove members | Yes | No |
| Change roles | Yes | No |
| Update/delete workspace | Yes | No |

Authentication answers “who are you?” through JWT. Authorization answers “what may you do here?” through membership and workspace-specific roles. A user has no global role.
