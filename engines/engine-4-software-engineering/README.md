# Engine 4: Software Engineering

## Purpose and Responsibilities
Maintains bidirectional requirement traceability and executes automated deterministic verification tests across the system's modules.

## Implementations (2 / 2)

### 1. Requirement Traceability
- **Source:** `engines/engine-4-software-engineering/requirement-traceability/traceabilityData.js` (`requirementsList`)
- **Frontend UI:** `frontend/pages/admin/se-traceability.html`
- **Endpoint:** `GET /api/se/traceability`
- **Concepts:** Requirement Traceability Matrix (RTM) mapping `REQ01`–`REQ13` (Functional & Non-Functional) to architectural modules, verification test case IDs (`TC01`–`TC13`), and implementation status.
- **Output:** `{ success: true, data: requirementsList, totalRequirements: 13 }`

### 2. Testing Dashboard
- **Source:** `engines/engine-4-software-engineering/testing-dashboard/testRunner.js` (`runAllTestCases`)
- **Frontend UI:** `frontend/pages/admin/se-testing-dashboard.html`
- **Endpoint:** `POST /api/se/run-tests`
- **Concepts:** Executes `TC01`–`TC12` against `FormValidator`, `db.getInMemStore()`, `checkIntervalConflict`, `allocateRoomsGreedy`, `runFCFS`, and `runPriorityScheduling`, returning pass/fail counts, pass rate, and expected vs actual comparisons. *(Note: `TC13` from the RTM is not yet in `testRunner.js`, and individual test `executionMs` values are static estimates while `totalDurationMs` is measured.)*

## Dependencies
- Imports Engine 1 (`fcfsScheduler`, `priorityScheduler`), Engine 2 (`intervalDetection`, `greedyRoomAllocation`), Engine 3 (`frontend/js/validation.js`), and `backend/config/db.js`.

## Execution Instructions
- **CLI Verification:** `npm run test-all`
- **API Verification:** `node tests/engine-tests/test_all_endpoints.js`
