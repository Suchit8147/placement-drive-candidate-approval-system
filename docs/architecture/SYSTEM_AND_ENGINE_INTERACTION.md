# System Architecture & Five-Engine Interaction

## 1. High-Level Request Flow

```mermaid
flowchart TD
    UI["Frontend (HTML/CSS/JS - Portals & 12 Engine Demos)"] --> API["Express.js Server (backend/app.js)"]
    API --> MW["Engine 3: Validation & RBAC Middleware"]
    API --> E1["Engine 1: OSPP (/api/ospp)"]
    API --> E2["Engine 2: DSA (/api/algorithms)"]
    API --> E4["Engine 4: SE (/api/se)"]
    API --> E5["Engine 5: DBMS (/api/dbms)"]
    API --> CRUD["Placement CRUD (/api/placement & /api/auth)"]

    CRUD --> E2
    E5 --> E2
    E4 --> E1
    E4 --> E2
    E4 --> MW
    CRUD --> DB["db.js (MySQL 8.x Pool + In-Memory Fallback)"]
    E5 --> DB
```

## 2. Verified Engine-to-Engine Interactions
1. **Placement CRUD (`interviewController.js`, `roomController.js`) → Engine 2 (`intervalDetection.js`):**
   Before inserting a new interview schedule or checking room availability, the placement controllers invoke `checkIntervalConflict()` to block overlapping room/interviewer bookings with HTTP `409 Conflict`.
2. **Engine 5 (`dbmsController.js`) → Engine 2 (`intervalDetection.js`):**
   `simulateConcurrentTransaction` uses `checkIntervalConflict()` to evaluate whether Transaction 2's requested slot overlaps Transaction 1's committed booking, triggering a simulated `ROLLBACK`.
3. **Engine 4 (`testRunner.js`) → Engines 1, 2, 3 & `db.js`:**
   `runAllTestCases()` directly imports and executes `runFCFS`, `runPriorityScheduling`, `checkIntervalConflict`, `allocateRoomsGreedy`, `frontend/js/validation.js`, and `db.getInMemStore()`.
4. **Engine 3 (`validationMiddleware.js`, `authMiddleware.js`, `roleMiddleware.js`) → Auth & WebTech Routes:**
   Protects registration, login, and role-specific endpoints (`/api/webtech/admin-only`, `/student-only`, `/hr-only`, `/interviewer-only`).

## 3. Dual-Mode Database Layer (`backend/config/db.js`)
- On startup, `initDB()` attempts to connect to MySQL (`placement_management`) via `mysql2/promise`.
- If MySQL is reachable, `isMySQLConnected()` returns `true` and queries execute against live MySQL.
- If MySQL is offline or unreachable, `db.js` falls back to `inMemoryDB` seeded with sample Users, Students, Companies, PlacementDrives, InterviewRounds, Applications, Rooms, Interviewers, InterviewSchedules, Results, and Notifications.
