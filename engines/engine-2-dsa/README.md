# Engine 2: DSA — Data Structures and Algorithms

## Purpose and Responsibilities
Provides deterministic conflict detection and optimal room partitioning for interview scheduling.

## Implementations (2 / 2)

### 1. Interval Overlap Detection
- **Source:** `engines/engine-2-dsa/interval-overlap/intervalDetection.js` (`checkIntervalConflict`)
- **Frontend UI:** `frontend/pages/admin/interval-detection.html`
- **Endpoint:** `POST /api/algorithms/check-conflict` (also `GET /api/algorithms/existing-schedules`)
- **Algorithm:** Linear scan `O(n)` over existing schedules for matching `roomId` or `interviewerId`, evaluating strict open-interval overlap: `(start2 < end1) AND (end2 > start1)`. Boundary-touching intervals (`end1 === start2` or `end2 === start1`) are permitted as non-conflicting.
- **Input:** `{ roomId, interviewerId?, startTime, endTime, customSchedules? }`
- **Output:** `{ algorithm, formula, hasConflict, totalEvaluated, conflictCount, conflictingSchedules, comparisonSteps, timeComplexity }`

### 2. Greedy Room Allocation
- **Source:** `engines/engine-2-dsa/greedy-room-allocation/greedyRoomAllocation.js` (`MinHeap`, `allocateRoomsGreedy`)
- **Frontend UI:** `frontend/pages/admin/greedy-allocation.html`
- **Endpoint:** `POST /api/algorithms/allocate-rooms`
- **Algorithm:** Interval Partitioning using a custom `MinHeap` keyed by room `freeTime` (earliest end time). Sorts interviews by start time `O(n log n)` and reuses the earliest-freeing room if `freeTime <= interview.start`, otherwise allocates a new room. Space complexity `O(d)` where `d` is minimum rooms required.
- **Input:** `{ interviews: [{ id, start, end, title? }] }`
- **Output:** `{ algorithm, totalInterviews, totalRoomsRequired, timeComplexity, spaceComplexity, sortedSchedules, allocationSteps, finalRoomAllocations }`

## Dependencies
- Used by `backend/routes/algorithmRoutes.js`, `backend/controllers/interviewController.js`, `backend/controllers/roomController.js`, `backend/controllers/dbmsController.js`, and `engines/engine-4-software-engineering/testing-dashboard/testRunner.js`.

## Execution Instructions
- **CLI Verification:** `npm run test-all`
- **API Verification:** `node tests/engine-tests/test_all_endpoints.js`
