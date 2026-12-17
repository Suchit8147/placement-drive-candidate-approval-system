# API Documentation

Base URL: `http://localhost:5000`

## Health & Auth
- `GET /api/health` — Server health and theme status (`200 ONLINE`)
- `POST /api/auth/register` — Register user (validated by `validateRegistration`)
- `POST /api/auth/login` — Authenticate and receive JWT (`validateLogin`)
- `GET /api/auth/me` — Get authenticated user (`authenticateToken`)

## Engine 1: OSPP (`/api/ospp`)
- `POST /api/ospp/fcfs` — Body: `{ processes: [{ id, arrivalTime, burstTime }] }`
- `POST /api/ospp/priority` — Body: `{ processes: [{ id, arrivalTime, burstTime, priority }], lowerNumberHigherPriority? }`
- `POST /api/ospp/semaphore` — Body: `{ candidateId?, resourceKey?, approvers: [{ id, role?, targetStatus?, arrivalOrder? }] }`
- `POST /api/ospp/bankers` — Body: `{ available: number[], processes: [{ id, allocation, max }], resourceNames?, request? }`

## Engine 2: DSA (`/api/algorithms`)
- `POST /api/algorithms/check-conflict` — Body: `{ roomId?, interviewerId?, startTime, endTime, customSchedules? }`
- `POST /api/algorithms/allocate-rooms` — Body: `{ interviews: [{ id, start, end }] }`
- `GET /api/algorithms/existing-schedules` — Fetch scheduled slots from DB / in-memory store

## Engine 3: Web Technology (`/api/webtech`)
- `POST /api/webtech/validate-demo` — Body: `{ formType, formData }`
- `GET /api/webtech/admin-only` — Protected (`admin`)
- `GET /api/webtech/student-only` — Protected (`student`)
- `GET /api/webtech/hr-only` — Protected (`hr`)
- `GET /api/webtech/interviewer-only` — Protected (`interviewer`)
- `POST /api/webtech/simulate-rbac` — Body: `{ simulatedRole, targetResource }`

## Engine 4: Software Engineering (`/api/se`)
- `GET /api/se/traceability` — Returns Requirement Traceability Matrix (`REQ01`–`REQ13`)
- `POST /api/se/run-tests` — Executes `runAllTestCases()` (`TC01`–`TC12`)

## Engine 5: DBMS (`/api/dbms`)
- `POST /api/dbms/transaction-demo` — Runs in-memory concurrent transaction & rollback simulation
- `POST /api/dbms/execute-procedure` — Executes `sp_update_application_status` (MySQL or in-memory fallback) and returns trigger notification

## Core Placement CRUD (`/api/placement`)
- `GET /api/placement/overview`, `GET /api/placement/users`, `POST /api/placement/reconnect-db`
- CRUD endpoints for `/students`, `/companies`, `/drives`, `/rounds`, `/applications` (and `POST /apply`, `PUT /applications/:id/status`), `/interviewers`, `/rooms` (and `POST /rooms/check-availability`), `/schedules`, `/results`, `/notifications` (and `PUT /notifications/:id/read`).
