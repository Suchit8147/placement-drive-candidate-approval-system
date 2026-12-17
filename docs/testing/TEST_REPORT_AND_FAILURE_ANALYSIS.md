# Testing Documentation & Failure Analysis Report

**Environment:** Windows, Node.js, Express (`backend/server.js`), MySQL 8.x (`placement_management`) + In-Memory Fallback.

---

## 1. Engine & System Test Results (Observed)

| Test ID | Engine | Test Objective | Input | Expected Output | Actual Output | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| **T-01** | Engine 1 (OSPP) | FCFS Scheduling order & metrics | `P1(0,4), P2(1,3), P3(2,1)` | Order `P1 -> P2 -> P3`; Avg WT/TAT computed | `Process A -> Process B -> Process C`, Avg WT `2.67`, Avg TAT `5.33` | **PASS** |
| **T-02** | Engine 1 (OSPP) | Priority Scheduling (lower = higher) | `C1(0,4,P3), C2(1,2,P1), C3(2,2,P2)` | `C2` runs ahead of `C3` after `C1` | `Candidate 1 -> Candidate 2 (High Prio) -> Candidate 3` | **PASS** |
| **T-03** | Engine 1 (OSPP) | Semaphore Mutex synchronization | `APP-101`, `HR_1`, `Admin_1` | First acquirer commits; `finalSemaphoreValue = 1` | `Committed By = HR_1`, `Final S = 1`, HTTP `200` | **PASS** |
| **T-04** | Engine 1 (OSPP) | Banker's safe-state detection | `Available [3,3,2]`, 5 drives (`D0`–`D4`) | `isSafe = true` with valid sequence | `isSafe = true`, `Sequence = D1 -> D3 -> D4 -> D0 -> D2`, HTTP `200` | **PASS** |
| **T-05** | Engine 2 (DSA) | Interval Overlap Detection | Existing `10:00–11:00`, Req `10:30–11:30` | `hasConflict = true` | `Conflict = true`, HTTP `200` | **PASS** |
| **T-06** | Engine 2 (DSA) | Greedy Room Allocation (Min-Heap) | 4 interviews (`10-11, 10-12, 11-12, 12-13`) | `totalRoomsRequired = 2` | `Rooms = 2`, HTTP `200` | **PASS** |
| **T-07** | Engine 3 (Web Tech) | Form Validation (valid & invalid) | Valid/invalid email & time window | Valid passes; invalid rejected | `Valid = true`, `Invalid Email = true`, HTTP `200` | **PASS** |
| **T-08** | Engine 3 (Web Tech) | RBAC access control | `student` role -> `admin-only` | HTTP `403 Forbidden` | `403 Forbidden = true` | **PASS** |
| **T-09** | Engine 4 (SE) | Requirement Traceability Matrix | `GET /api/se/traceability` | `13` requirements returned | `200 Requirements = 13` | **PASS** |
| **T-10** | Engine 4 (SE) | Automated Test Runner | `POST /api/se/run-tests` | `12/12` internal tests pass | `200 Passed = 12/12` in `5ms` | **PASS** |
| **T-11** | Engine 5 (DBMS) | Concurrent Transaction Rollback *(In-Memory Sim)* | `POST /api/dbms/transaction-demo` | TX1 commits, overlapping TX2 rolls back | `CONSISTENT (Exactly 1 booking granted, 1 rolled back)` | **PASS** |
| **T-12** | Engine 5 (DBMS) | Stored Procedure & Trigger | `POST /api/dbms/execute-procedure` | `sp_update_application_status` updates & creates notification | `200 sp_update_application_status` | **PASS** |
| **T-13** | Placement CRUD | 11-Table REST APIs & `409` Conflict | `node tests/engine-tests/test_management_apis.js` | All 11 tables CRUD + `409 ROOM_CONFLICT` | All 11 tables verified; `409 ROOM_CONFLICT` returned | **PASS** |
| **T-14** | Infrastructure | Live MySQL Connectivity | `initDB()` against host MySQL | Connected to `placement_management` | `Connected to live MySQL 8.x database: placement_management` | **PASS** |

---

## 2. Negative & Boundary Tests (Observed)

| Test ID | Target | Invalid / Boundary Input | Expected Output | Actual Output | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| **N-01** | `POST /api/ospp/semaphore` | `{ approvers: [] }` | HTTP `400` validation error | HTTP `400`: `"Invalid input: Expected non-empty array of approvers..."` | **PASS** |
| **N-02** | `POST /api/ospp/bankers` | `{ available: [], processes: [] }` | HTTP `400` validation error | HTTP `400`: `"Invalid input: Expected available[] and non-empty processes..."` | **PASS** |
| **N-03** | Banker's Algorithm | `Available [0,0,0]`, `D1(Alloc[1,0,0], Max[2,1,0])`, `D2(Alloc[0,1,0], Max[1,2,0])` | `isSafe = false`, `unfinished = ["D1","D2"]` | `{"isSafe":false,"unfinished":["D1","D2"]}` | **PASS** |
| **N-04** | DSA Boundary Touch | Existing `10:00–11:00`, Req `11:00–12:00` (`TC07`) | `hasConflict = false` | `PASS` (Boundary touch allowed) | **PASS** |

---

## 3. Failure Analysis & Corrective Actions

| Defect / Failure | Origin | Defect Details | Corrective Action | Retest Result |
| :--- | :--- | :--- | :--- | :--- |
| **F-01:** `test_all_endpoints.js` & `test_management_apis.js` failed to resolve `./backend/app` | Introduced by restructuring (moving tests to `tests/engine-tests/`) | Relative imports still pointed to `./backend/...` instead of `../../backend/...` | Updated `require` paths to `../../backend/app` and `../../backend/config/db` | **PASS** (both suites pass 100%) |
| **F-02:** `node backend/server.js` failed with `EADDRINUSE :::5000` during test run | Host environment | Port `5000` was already occupied on the host machine | Verified server startup & UI HTTP `200` on ports `5055` and `5056` | **PASS** (`/api/health` `200`, UI `200`) |
| **F-03:** `backend/.env.example` had `DB_NAME=placement_management_system` | Existed before restructuring | Conflicted with active `placement_management` database | Updated `backend/.env.example` to `DB_NAME=placement_management` and archived `schema.sql` as `legacy_schema.sql` | **PASS** (matches active MySQL DB) |
| **F-04:** Missing Engine 1 modules (`Semaphore Mutex`, `Banker's Algorithm`) | Existed before restructuring | Documented in architecture docs but absent from `backend/` and `frontend/` | Implemented `semaphoreMutex.js`, `bankersAlgorithm.js`, `/api/ospp/semaphore`, `/api/ospp/bankers`, and UI pages | **PASS** (unit + API + UI verified) |

---

## 4. Known Remaining Limitations
1. `engines/engine-5-dbms/transactions-rollback/` (`simulateConcurrentTransaction`) is an **in-memory simulation** rather than live MySQL `START TRANSACTION` / `ROLLBACK`.
2. `traceabilityData.js` lists 13 requirements (`REQ01`–`REQ13`), whereas `testRunner.js` executes 12 test cases (`TC01`–`TC12`).
