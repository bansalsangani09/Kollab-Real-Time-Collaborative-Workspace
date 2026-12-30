# Kollab – Real-Time Collaborative Workspace

Local full-stack MVP for a real-time collaborative workspace with authentication, workspace management, invitations, tasks, Kanban, Socket.IO synchronization, comments, notifications and activity feeds.

## Stack

- Frontend: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui-compatible primitives, TanStack Query, Zustand, Axios, React Hook Form, Zod
- Backend: NestJS, TypeScript, Prisma, PostgreSQL, Socket.IO, JWT, bcrypt, class-validator/class-transformer
- Local database: PostgreSQL 16 running directly on the host

## Prerequisites

Node.js 20+, npm, and PostgreSQL 16+.

## Installation

```bash
cd frontend && npm install
cd ../backend && npm install
```

Copy `frontend/.env.example` to `frontend/.env.local` and `backend/.env.example` to `backend/.env`, then set the local PostgreSQL credentials.

## Database

Start PostgreSQL locally, create a database named `kollab`, and configure the connection string in `backend/.env`.

Then, from the backend directory:

```bash
cd backend
npx prisma generate
npx prisma migrate dev --name init
npx prisma db seed
```

## Run locally

In separate terminals:

```bash
cd backend && npm run start:dev
cd frontend && npm run dev
```

The frontend is at http://localhost:3000 and the API health check is at http://localhost:5000/api/health.

Authentication endpoints are documented in [docs/api.md](./docs/api.md). Database relationships and migrations are documented in [docs/database.md](./docs/database.md).

## Verification commands

```bash
cd frontend && npm run build && npm run lint
cd ../backend && npm run build && npm run lint
```

## Local startup

```bash
cd backend && npm run start:dev
cd frontend && npm run dev
```

Frontend: http://localhost:3000. API: http://localhost:5000/api. Socket.IO uses the same backend origin.
