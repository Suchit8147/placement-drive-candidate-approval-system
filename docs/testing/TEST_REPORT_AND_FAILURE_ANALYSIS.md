# Testing Documentation & Failure Analysis Report

**Environment:** Windows, Node.js, Express (`backend/server.js`), MySQL 8.x (`placement_management`) + In-Memory Fallback.  
**Test Runner:** `npm run test-all` (`tests/engine-tests/test_all_engines.js`)

---

## 1. Automated Test Coverage Summary (57 Total Test Cases)

| Suite File | Scope | Test Cases | Mode |
| :--- | :--- | :---: | :--- |
| `tests/unit/engine1_ospp.test.js` | OSPP (FCFS, Priority, Semaphore, Banker's) | 22 | Deterministic Unit Tests |
| `tests/unit/engine2_dsa.test.js` | DSA (Interval Overlap, Greedy Room Alloc) | 15 | Deterministic Unit Tests |
| `tests/unit/engine3_webtech.test.js` | Web Tech (Form Validation, JWT/RBAC) | 11 | Unit + Express HTTP Integration |
| `tests/unit/engine4_dbms_inmem.test.js` | DBMS (`simulateConcurrentTransaction`, `executeStatusProcedure`) | 6 | In-Memory Simulation Tests |
| `tests/integration/engine4_dbms_mysql.test.js` | DBMS (MySQL Transactions, Constraints, Stored Proc, Trigger) | 3 | Live MySQL Integration Tests |

> **Observed Implementation Limitations:**
> - **In-Memory Simulation:** `simulateConcurrentTransaction` (`POST /api/dbms/transaction-demo`) is an in-memory simulation; live MySQL `ROLLBACK`, constraints, and `sp_update_application_status` + `trg_application_status_notification` are tested separately in `tests/integration/engine4_dbms_mysql.test.js` with automatic cleanup.
> - **Phone Validation:** `FormValidator` (`frontend/js/validation.js`), `validationMiddleware.js`, and `POST /api/webtech/validate-demo` do not implement phone-number format validation; only email, password length, role, CGPA range, and interview room/time bounds are validated.
> - **Priority Scheduling Aging:** `priorityScheduler.js` implements non-preemptive priority scheduling without starvation aging.
> - **Semaphore Explicit Release:** `BinarySemaphore` requires explicit `signal(actorId)` calls rather than an automatic `try/finally` release wrapper.

---

## 2. Detailed Test Results by Engine (Observed)

### Engine 1: OSPP (22/22 PASS)
| Test ID | Implementation | Scenario | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `OSPP-FCFS-01` | FCFS | Empty queue | Throw non-empty array error | Error thrown | **PASS** |
| `OSPP-FCFS-02` | FCFS | Single candidate (`AT=2, BT=4`) | IDLE `0..2`, `CT=6, WT=0, TAT=4` | `CT=6, WT=0, TAT=4` | **PASS** |
| `OSPP-FCFS-03` | FCFS | Multiple arrival times | Order `P1->P2->P3`, `AvgWT=2.33, AvgTAT=5.67` | `AvgWT=2.33, AvgTAT=5.67` | **PASS** |
| `OSPP-FCFS-04` | FCFS | Equal arrival times | Tie-break by ID (`C1->C2`) | `C1->C2` | **PASS** |
| `OSPP-FCFS-05` | FCFS | Zero/negative burst time | Clamped to `1` by implementation | `burstTime=1` | **PASS** |
| `OSPP-PRIO-01` | Priority | Higher-priority ready candidate | `Low->High->Med` (non-preemptive) | `Low->High->Med` | **PASS** |
| `OSPP-PRIO-02` | Priority | Lowest-priority candidate | `P=10` executes last | `B->C->A` | **PASS** |
| `OSPP-PRIO-03` | Priority | Equal priority & arrival | Tie-break by ID (`C1->C2`) | `C1->C2` | **PASS** |
| `OSPP-PRIO-04` | Priority | Non-numeric priority | Defaults to `1` | `priority=1` | **PASS** |
| `OSPP-PRIO-05` | Priority | Empty list | Throw error | Error thrown | **PASS** |
| `OSPP-SEM-01` | Semaphore | Single coordinator request | Commits & releases (`S=1`) | `committedBy=HR_1, S=1` | **PASS** |
| `OSPP-SEM-02` | Semaphore | Simultaneous requests | Mutual exclusion + idempotent guard | Blocked queued; `S=1` | **PASS** |
| `OSPP-SEM-03` | Semaphore | Wrong signaler ownership | Ownership violation error; handoff | Error thrown; handoff OK | **PASS** |
| `OSPP-SEM-04` | Semaphore | Empty approvers list | Throw error | Error thrown | **PASS** |
| `OSPP-BANK-01` | Banker's | Safe system state | Safe sequence `D1->D3->D4->D0->D2` | `isSafe=true` | **PASS** |
| `OSPP-BANK-02` | Banker's | Unsafe state (`[0,0,0]`) | `isSafe=false`, `unfinished=[D1,D2]` | `isSafe=false` | **PASS** |
| `OSPP-BANK-03` | Banker's | Valid request (`D1: [1,0,2]`) | Granted (safe) | `granted=true` | **PASS** |
| `OSPP-BANK-04` | Banker's | Request > Need | Denied (`Exceeded Maximum Claim`) | `granted=false` | **PASS** |
| `OSPP-BANK-05` | Banker's | Request > Available | Denied (`Insufficient Available`) | `granted=false` | **PASS** |
| `OSPP-BANK-06` | Banker's | `Allocation > Max` | Throw error | Error thrown | **PASS** |
| `OSPP-BANK-07` | Banker's | Zero resources & zero need | `isSafe=true` (`Z1`) | `isSafe=true` | **PASS** |
| `OSPP-BANK-08` | Banker's | Empty / mismatched matrices | Throw error | Error thrown | **PASS** |

### Engine 2: DSA (15/15 PASS)
| Test ID | Implementation | Scenario | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `DSA-INT-01` | Interval Overlap | Overlapping (`10:30–11:30` vs `10:00–11:00`) | `hasConflict=true` | `hasConflict=true` | **PASS** |
| `DSA-INT-02` | Interval Overlap | Disjoint (`12:00–13:00`) | `hasConflict=false` | `hasConflict=false` | **PASS** |
| `DSA-INT-03` | Interval Overlap | Identical interval | `hasConflict=true` | `hasConflict=true` | **PASS** |
| `DSA-INT-04` | Interval Overlap | Adjacent (`09:00–10:00`, `11:00–12:00`) | `hasConflict=false` (non-conflicting policy) | `hasConflict=false` | **PASS** |
| `DSA-INT-05` | Interval Overlap | Nested (`10:15–10:45`) | `hasConflict=true` | `hasConflict=true` | **PASS** |
| `DSA-INT-06` | Interval Overlap | Multiple overlapping | `conflictCount=2` | `conflictCount=2` | **PASS** |
| `DSA-INT-07` | Interval Overlap | Empty `existingSchedules` | `hasConflict=false` | `hasConflict=false` | **PASS** |
| `DSA-INT-08` | Interval Overlap | Invalid / inverted bounds | Throw error | Error thrown | **PASS** |
| `DSA-GRD-01` | Greedy Alloc | Empty interviews | Throw error | Error thrown | **PASS** |
| `DSA-GRD-02` | Greedy Alloc | 1 interview | `1` room | `1` room | **PASS** |
| `DSA-GRD-03` | Greedy Alloc | 3 mutually overlapping | `3` rooms | `3` rooms | **PASS** |
| `DSA-GRD-04` | Greedy Alloc | 3 sequential adjacent | `1` room reused | `1` room | **PASS** |
| `DSA-GRD-05` | Greedy Alloc | 4 partially overlapping | `2` rooms | `2` rooms | **PASS** |
| `DSA-GRD-06` | Greedy Alloc | Same start time | `2` rooms | `2` rooms | **PASS** |
| `DSA-GRD-07` | Greedy Alloc | Inverted interview bounds | Throw error | Error thrown | **PASS** |

### Engine 3: Web Technology (11/11 PASS)
| Test ID | Implementation | Scenario | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `WEB-VAL-01` | Validation | All fields empty | Middleware `400`; API `isValid=false` | `400` / `isValid=false` | **PASS** |
| `WEB-VAL-02` | Validation | Missing fields & invalid email | Rejected | Rejected | **PASS** |
| `WEB-VAL-03` | Validation | Password (`5` vs `6`) & CGPA (`0..10`) bounds | Boundaries enforced | Boundaries enforced | **PASS** |
| `WEB-VAL-04` | Validation | Invalid room/interviewer & inverted time | Middleware `400` | `400` | **PASS** |
| `WEB-VAL-05` | Validation | Valid student registration | `isValid=true` | `isValid=true` | **PASS** |
| `WEB-RBAC-01` | RBAC | `admin`, `hr`, `student` authorized routes + `/api/auth/profile` | HTTP `200` | HTTP `200` | **PASS** |
| `WEB-RBAC-02` | RBAC | `student`/`hr` -> `/admin-only` | HTTP `403` | HTTP `403` | **PASS** |
| `WEB-RBAC-03` | RBAC | Missing token | HTTP `401` | HTTP `401` | **PASS** |
| `WEB-RBAC-04` | RBAC | Invalid/tampered token | HTTP `403` | HTTP `403` | **PASS** |
| `WEB-RBAC-05` | RBAC | Expired token | HTTP `403` | HTTP `403` | **PASS** |
| `WEB-RBAC-06` | RBAC | Token missing `role` claim | HTTP `401` | HTTP `401` | **PASS** |

### Engine 4: DBMS — In-Memory Simulation (6/6 PASS) & Live MySQL Integration (3/3 PASS)
| Test ID | Implementation | Scenario | Expected | Actual | Status |
| :--- | :--- | :--- | :--- | :--- | :---: |
| `DBMS-SIM-TX-01` | Transactions (Sim) | Concurrent TX1 commit & TX2 rollback | TX1 `COMMITTED`, TX2 `ROLLED_BACK` | 1 row added | **PASS** |
| `DBMS-SIM-TX-02` | Transactions (Sim) | TX1 conflicts with existing schedule | TX1 `ROLLED_BACK` | Data consistent | **PASS** |
| `DBMS-SIM-TX-03` | Transactions (Sim) | Invalid timestamp | HTTP `500`, no store mutation | Store unchanged | **PASS** |
| `DBMS-SIM-SP-01` | Stored Proc (Sim) | Missing/invalid status | HTTP `400` | HTTP `400` | **PASS** |
| `DBMS-SIM-SP-02` | Stored Proc (Sim) | Non-existent `applicationId` | HTTP `404`, no notification | HTTP `404` | **PASS** |
| `DBMS-SIM-SP-03` | Stored Proc (Sim) | Valid status update | Application updated + notification | Updated + 1 notif | **PASS** |
| `DBMS-MYSQL-TX-01` | Transactions (MySQL) | Live `ROLLBACK` restores pre-tx state | `0` rows persisted | `0` rows persisted | **PASS** |
| `DBMS-MYSQL-CONST-01` | Constraints (MySQL) | Duplicate email & invalid FK | `ER_DUP_ENTRY` & FK error | Both rejected | **PASS** |
| `DBMS-MYSQL-SP-01` | Proc & Trigger (MySQL) | `sp_update_application_status` + `trg_application_status_notification` | Row updated, trigger fired, missing=0 | Verified & cleaned up | **PASS** |

---

## 3. Failure Analysis & Corrective Actions
* **MySQL Integration Test Self-Containment:** Initial live MySQL run failed on `DBMS-MYSQL-CONST-01` and `DBMS-MYSQL-SP-01` because the live `placement_management` database did not have pre-seeded `admin@college.edu` / `PlacementDrives(id=1)` rows. Fixed by creating temporary HR/Company/Drive/Student/Application rows inside the test and deleting them in `finally` (cascading cleanup). Retest: **3/3 PASS**.
* **Sandbox Note:** Inside a network-isolated sandbox, `npm run test-all` cleanly skips the 3 live MySQL tests (`SKIPPED`) instead of faking a `PASS`; when run with host MySQL access, all **57/57** tests pass.
