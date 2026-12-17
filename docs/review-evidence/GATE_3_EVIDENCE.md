# Sprint 2 / Gate 3 Review Evidence

## 1. Five-Engine & Twelve-Implementation Verification Matrix

| Engine | Implementation | Backend / SQL Source | Frontend UI | Status |
| :--- | :--- | :--- | :--- | :---: |
| **Engine 1: OSPP** | 1. FCFS Scheduling | `engines/engine-1-ospp/fcfs/fcfsScheduler.js` | `frontend/pages/admin/ospp-fcfs.html` | Verified |
| **Engine 1: OSPP** | 2. Priority Scheduling | `engines/engine-1-ospp/priority-scheduling/priorityScheduler.js` | `frontend/pages/admin/ospp-priority.html` | Verified |
| **Engine 1: OSPP** | 3. Semaphore Mutex | `engines/engine-1-ospp/semaphore/semaphoreMutex.js` | `frontend/pages/admin/ospp-semaphore.html` | Verified |
| **Engine 1: OSPP** | 4. Banker's Deadlock Avoidance | `engines/engine-1-ospp/bankers-algorithm/bankersAlgorithm.js` | `frontend/pages/admin/ospp-bankers.html` | Verified |
| **Engine 2: DSA** | 5. Interval Overlap Detection | `engines/engine-2-dsa/interval-overlap/intervalDetection.js` | `frontend/pages/admin/interval-detection.html` | Verified |
| **Engine 2: DSA** | 6. Greedy Room Allocation | `engines/engine-2-dsa/greedy-room-allocation/greedyRoomAllocation.js` | `frontend/pages/admin/greedy-allocation.html` | Verified |
| **Engine 3: Web Tech** | 7. Form Validation Demo | `backend/middleware/validationMiddleware.js`, `frontend/js/validation.js` | `frontend/pages/admin/web-form-validation.html` | Verified |
| **Engine 3: Web Tech** | 8. Role-Based Access Control | `backend/middleware/authMiddleware.js`, `roleMiddleware.js` | `frontend/pages/admin/web-rbac.html` | Verified |
| **Engine 4: SE** | 9. Requirement Traceability | `engines/engine-4-software-engineering/requirement-traceability/traceabilityData.js` | `frontend/pages/admin/se-traceability.html` | Verified |
| **Engine 4: SE** | 10. Testing Dashboard | `engines/engine-4-software-engineering/testing-dashboard/testRunner.js` | `frontend/pages/admin/se-testing-dashboard.html` | Verified |
| **Engine 5: DBMS** | 11. Transactions and Rollback | `backend/controllers/dbmsController.js` *(In-Memory Simulation)* | `frontend/pages/admin/dbms-transaction.html` | Verified (Sim) |
| **Engine 5: DBMS** | 12. Triggers & Stored Procedures | `database/procedures/stored_procedure.sql`, `trigger.sql` | `frontend/pages/admin/dbms-procedures.html` | Verified |

---

## 2. Verified CLI Test Outputs (Summary)
- `npm run test-all` (`tests/engine-tests/test_all_engines.js`): Passed — OSPP (FCFS, Priority, Semaphore Mutex, Banker's), DSA (Interval Overlap, Greedy Room Allocation), Web Tech Validation, SE (`13` RTM requirements, `12/12` automated tests in `5ms`).
- `node tests/engine-tests/test_all_endpoints.js`: Passed — All engine endpoints + `/api/health` + `/api/placement/drives` responded with expected `200` / `403`.
- `node tests/engine-tests/test_management_apis.js`: Passed — All 11 table CRUD endpoints + `409 ROOM_CONFLICT` verified.
- Live MySQL check (`initDB()`): `[Database] Connected to live MySQL 8.x database: placement_management`.

---

## 3. Screenshot Evidence Placeholders (`docs/screenshots/`)
*(Capture and save actual browser screenshots into `docs/screenshots/` before Gate 3 submission.)*
- `docs/screenshots/01-home-engines-launchpad.png` — Main portal (`frontend/index.html`)
- `docs/screenshots/02-admin-dashboard.png` — Admin Master Console (`frontend/pages/admin/dashboard.html`)
- `docs/screenshots/03-ospp-semaphore-mutex.png` — Semaphore Mutex UI (`ospp-semaphore.html`)
- `docs/screenshots/04-ospp-bankers-algorithm.png` — Banker's Algorithm UI (`ospp-bankers.html`)
- `docs/screenshots/05-dsa-interval-and-greedy.png` — DSA Interval & Greedy Room Allocation UIs
- `docs/screenshots/06-se-testing-dashboard.png` — SE Testing Dashboard (`12/12` pass)
- `docs/screenshots/07-dbms-procedures-triggers.png` — DBMS Stored Procedure & Trigger output

---

## 4. Git Contribution Evidence Placeholders
*(Populate with `git log --oneline` and contributor breakdown after Phase 7 engine-wise commits are completed.)*
- Base commits preserved: `3ec6113` (`initial commit`), `0d78360` (`Initial project implementation`)
- Backup branch: `backup-pre-restructure`
- Phase 7 engine-wise commits: *(Pending user approval)*
