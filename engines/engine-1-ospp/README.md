# Engine 1: OSPP — Operating Systems Principles and Concurrency

## Purpose and Responsibilities
Models OS-level CPU/task scheduling, mutual exclusion, and deadlock avoidance for placement drive workflows (application queues, candidate verification, concurrent approval synchronization, and multi-resource drive allocation).

## Implementations (4 / 4)

### 1. Application Submission Queue — FCFS Scheduling
- **Source:** `engines/engine-1-ospp/fcfs/fcfsScheduler.js` (`runFCFS`)
- **Frontend UI:** `frontend/pages/admin/ospp-fcfs.html`
- **Endpoint:** `POST /api/ospp/fcfs`
- **Algorithm:** Non-preemptive First-Come, First-Served sorting by `arrivalTime` ascending (tie-breaker: process `id`). Computes `completionTime`, `turnaroundTime = CT - AT`, `waitingTime = TAT - BT`, Gantt chart (including `IDLE` gaps), and averages.
- **Input:** `{ processes: [{ id, arrivalTime, burstTime }] }`
- **Output:** `{ algorithm, executionOrder, ganttChart, processResults, metrics, stepByStepLog }`

### 2. Candidate Prioritization and Verification Queue — Priority Scheduling
- **Source:** `engines/engine-1-ospp/priority-scheduling/priorityScheduler.js` (`runPriorityScheduling`)
- **Frontend UI:** `frontend/pages/admin/ospp-priority.html`
- **Endpoint:** `POST /api/ospp/priority`
- **Algorithm:** Non-preemptive Priority Scheduling with arrival times. Selects the highest-priority arrived process (`lowerNumberHigherPriority` defaults to `true`, tie-breaking by `arrivalTime` then `id`).
- **Input:** `{ processes: [{ id, arrivalTime, burstTime, priority }], lowerNumberHigherPriority }`
- **Output:** `{ algorithm, priorityConvention, priorityOrder, executionOrder, ganttChart, processResults, metrics, stepByStepLog }`

### 3. Candidate Approval Synchronization — Semaphore Mutex
- **Source:** `engines/engine-1-ospp/semaphore/semaphoreMutex.js` (`BinarySemaphore`, `simulateCandidateApprovalSync`)
- **Frontend UI:** `frontend/pages/admin/ospp-semaphore.html`
- **Endpoint:** `POST /api/ospp/semaphore`
- **Algorithm:** Binary Semaphore (`S = 1` unlocked, `S = 0` locked) with `wait(S)` (`P`) and `signal(S)` (`V`) operations and a FIFO wait queue. Ensures only one concurrent reviewer (HR, Admin, Interviewer) enters the critical section at a time, preventing lost updates or double approvals via an idempotent state guard.
- **Input:** `{ candidateId, resourceKey?, approvers: [{ id, role, targetStatus, arrivalOrder }] }`
- **Output:** `{ algorithm, resourceKey, initialSemaphoreValue, finalSemaphoreValue, raceConditionPrevented, finalCandidateStatus, committedBy, criticalSectionOrder, timeline }`

### 4. Banker's Deadlock Avoidance
- **Source:** `engines/engine-1-ospp/bankers-algorithm/bankersAlgorithm.js` (`runBankersAlgorithm`)
- **Frontend UI:** `frontend/pages/admin/ospp-bankers.html`
- **Endpoint:** `POST /api/ospp/bankers`
- **Algorithm:** Dijkstra's Banker's Algorithm (`Need = Max - Allocation`). Executes the Safety Algorithm (`Work = Available`, iteratively finding `Finish[i] == false && Need[i] <= Work`) and optionally the Resource-Request Algorithm (tentatively allocates if `Request <= Need` and `Request <= Available`, rolling back if the resulting state is unsafe).
- **Input:** `{ available: number[], processes: [{ id, allocation: number[], max: number[] }], resourceNames?, request?: { processId, resources } }`
- **Output:** `{ algorithm, available, isSafe, safeSequence, unfinishedProcesses, finalWorkVector, needMatrix, stepLog, requestEvaluation }`

## Dependencies
- `backend/routes/osppRoutes.js` (Express router mounted at `/api/ospp`)
- `engines/engine-4-software-engineering/testing-dashboard/testRunner.js` (imports `runFCFS`, `runPriorityScheduling`)

## Execution Instructions
- **CLI Verification:** `npm run test-all`
- **API Verification:** `node tests/engine-tests/test_all_endpoints.js`
- **Browser UI:** Start `npm start` and visit `http://localhost:5000/pages/admin/ospp-fcfs.html`, `ospp-priority.html`, `ospp-semaphore.html`, and `ospp-bankers.html`.
