const assert = require('node:assert/strict');
const { runFCFS } = require('../../engines/engine-1-ospp/fcfs/fcfsScheduler');
const { runPriorityScheduling } = require('../../engines/engine-1-ospp/priority-scheduling/priorityScheduler');
const { BinarySemaphore, simulateCandidateApprovalSync } = require('../../engines/engine-1-ospp/semaphore/semaphoreMutex');
const { runBankersAlgorithm } = require('../../engines/engine-1-ospp/bankers-algorithm/bankersAlgorithm');

function runTests() {
  const results = [];
  function test(id, scenario, fn) {
    try {
      const detail = fn();
      results.push({ id, engine: 'Engine 1 (OSPP)', scenario, status: 'PASS', detail: detail || 'Verified' });
    } catch (err) {
      results.push({ id, engine: 'Engine 1 (OSPP)', scenario, status: 'FAIL', detail: err.message });
    }
  }

  // --- 1.1 FCFS Scheduling ---
  test('OSPP-FCFS-01', 'Empty application queue throws error', () => {
    assert.throws(() => runFCFS([]), /non-empty array/);
    return 'Threw expected non-empty array error';
  });

  test('OSPP-FCFS-02', 'Single candidate scheduling', () => {
    const out = runFCFS([{ id: 'C1', arrivalTime: 2, burstTime: 4 }]);
    assert.deepEqual(out.executionOrder, ['C1']);
    assert.equal(out.ganttChart[0].isIdle, true);
    assert.equal(out.processResults[0].completionTime, 6);
    assert.equal(out.processResults[0].waitingTime, 0);
    assert.equal(out.processResults[0].turnaroundTime, 4);
    return 'CT=6, WT=0, TAT=4 with IDLE gap 0..2';
  });

  test('OSPP-FCFS-03', 'Multiple candidates with different arrival times', () => {
    const out = runFCFS([
      { id: 'P2', arrivalTime: 2, burstTime: 3 },
      { id: 'P1', arrivalTime: 0, burstTime: 5 },
      { id: 'P3', arrivalTime: 4, burstTime: 2 }
    ]);
    assert.deepEqual(out.executionOrder, ['P1', 'P2', 'P3']);
    // P1: CT=5,TAT=5,WT=0 | P2: CT=8,TAT=6,WT=3 | P3: CT=10,TAT=6,WT=4
    assert.equal(out.metrics.averageWaitingTime, 2.33);
    assert.equal(out.metrics.averageTurnaroundTime, 5.67);
    return 'Order P1->P2->P3, AvgWT=2.33, AvgTAT=5.67';
  });

  test('OSPP-FCFS-04', 'Multiple candidates with same arrival time (tie-break by ID)', () => {
    const out = runFCFS([
      { id: 'C2', arrivalTime: 1, burstTime: 2 },
      { id: 'C1', arrivalTime: 1, burstTime: 3 }
    ]);
    assert.deepEqual(out.executionOrder, ['C1', 'C2']);
    assert.equal(out.processResults[0].waitingTime, 0);
    assert.equal(out.processResults[1].waitingTime, 3);
    return 'Tie-break by ID: C1->C2';
  });

  test('OSPP-FCFS-05', 'Zero or invalid burst time clamped to 1 by implementation', () => {
    const out = runFCFS([
      { id: 'Z1', arrivalTime: 0, burstTime: 0 },
      { id: 'N1', arrivalTime: 0, burstTime: -5 }
    ]);
    assert.equal(out.processResults[0].burstTime, 1);
    assert.equal(out.processResults[1].burstTime, 1);
    return 'burstTime 0 and -5 clamped to minimum 1';
  });

  // --- 1.2 Priority Scheduling ---
  test('OSPP-PRIO-01', 'Highest-priority candidate dispatched first when ready', () => {
    const out = runPriorityScheduling([
      { id: 'Low', arrivalTime: 0, burstTime: 4, priority: 5 },
      { id: 'High', arrivalTime: 1, burstTime: 2, priority: 1 },
      { id: 'Med', arrivalTime: 2, burstTime: 3, priority: 3 }
    ]);
    // Non-preemptive: Low starts at t=0..4, then High (P=1) beats Med (P=3)
    assert.deepEqual(out.executionOrder, ['Low', 'High', 'Med']);
    return 'Order Low->High->Med (non-preemptive)';
  });

  test('OSPP-PRIO-02', 'Lowest-priority candidate executes last', () => {
    const out = runPriorityScheduling([
      { id: 'A', arrivalTime: 0, burstTime: 2, priority: 10 },
      { id: 'B', arrivalTime: 0, burstTime: 2, priority: 1 },
      { id: 'C', arrivalTime: 0, burstTime: 2, priority: 5 }
    ]);
    assert.deepEqual(out.executionOrder, ['B', 'C', 'A']);
    return 'Lowest priority A (P=10) executed last';
  });

  test('OSPP-PRIO-03', 'Equal priority & equal arrival times tie-break by ID', () => {
    const out = runPriorityScheduling([
      { id: 'C2', arrivalTime: 0, burstTime: 2, priority: 2 },
      { id: 'C1', arrivalTime: 0, burstTime: 2, priority: 2 }
    ]);
    assert.deepEqual(out.executionOrder, ['C1', 'C2']);
    return 'Equal priority & arrival tie-broken by ID: C1->C2';
  });

  test('OSPP-PRIO-04', 'Invalid/non-numeric priority defaults to 1', () => {
    const out = runPriorityScheduling([
      { id: 'P_INV', arrivalTime: 0, burstTime: 2, priority: 'abc' },
      { id: 'P_TWO', arrivalTime: 0, burstTime: 2, priority: 2 }
    ]);
    assert.equal(out.processResults[0].priority, 1);
    assert.deepEqual(out.executionOrder, ['P_INV', 'P_TWO']);
    return 'Non-numeric priority defaulted to 1';
  });

  test('OSPP-PRIO-05', 'Empty candidate list throws error', () => {
    assert.throws(() => runPriorityScheduling([]), /non-empty array/);
    return 'Threw expected non-empty array error';
  });

  // --- 1.3 Semaphore Mutex ---
  test('OSPP-SEM-01', 'Single coordinator request acquires and releases lock cleanly', () => {
    const out = simulateCandidateApprovalSync({
      candidateId: 'APP-1',
      approvers: [{ id: 'HR_1', role: 'hr', targetStatus: 'shortlisted' }]
    });
    assert.equal(out.committedBy, 'HR_1');
    assert.equal(out.finalCandidateStatus, 'shortlisted');
    assert.equal(out.finalSemaphoreValue, 1);
    return 'Single request committed & released (S=1)';
  });

  test('OSPP-SEM-02', 'Simultaneous requests enforce mutual exclusion and idempotent guard', () => {
    const out = simulateCandidateApprovalSync({
      candidateId: 'APP-2',
      approvers: [
        { id: 'HR_1', role: 'hr', targetStatus: 'shortlisted', arrivalOrder: 1 },
        { id: 'Admin_1', role: 'admin', targetStatus: 'selected', arrivalOrder: 2 },
        { id: 'Panel_1', role: 'interviewer', targetStatus: 'rejected', arrivalOrder: 3 }
      ]
    });
    assert.equal(out.committedBy, 'HR_1');
    assert.equal(out.finalCandidateStatus, 'shortlisted');
    assert.equal(out.finalSemaphoreValue, 1);
    assert.equal(out.raceConditionPrevented, true);
    assert.ok(out.timeline.some(t => t.state === 'BLOCKED_IN_QUEUE'));
    return 'Blocked concurrent actors; HR_1 committed; S restored to 1';
  });

  test('OSPP-SEM-03', 'BinarySemaphore ownership violation throws error on wrong signaler', () => {
    const sem = new BinarySemaphore(1);
    assert.equal(sem.wait('A1').acquired, true);
    assert.equal(sem.wait('A2').queued, true);
    assert.throws(() => sem.signal('A2'), /ownership violation/);
    const handoff = sem.signal('A1');
    assert.equal(handoff.handedOffTo, 'A2');
    assert.equal(sem.signal('A2').semaphoreValue, 1);
    return 'Ownership violation blocked; handoff A1->A2->unlock verified';
  });

  test('OSPP-SEM-04', 'Empty approvers list throws error', () => {
    assert.throws(() => simulateCandidateApprovalSync({ candidateId: 'APP-3', approvers: [] }), /non-empty array/);
    return 'Threw expected non-empty array error';
  });

  // --- 1.4 Banker's Algorithm ---
  const safeFixture = {
    available: [3, 3, 2],
    processes: [
      { id: 'D0', allocation: [0, 1, 0], max: [7, 5, 3] },
      { id: 'D1', allocation: [2, 0, 0], max: [3, 2, 2] },
      { id: 'D2', allocation: [3, 0, 2], max: [9, 0, 2] },
      { id: 'D3', allocation: [2, 1, 1], max: [2, 2, 2] },
      { id: 'D4', allocation: [0, 0, 2], max: [4, 3, 3] }
    ]
  };

  test('OSPP-BANK-01', 'Safe system state returns valid safe sequence', () => {
    const out = runBankersAlgorithm(safeFixture);
    assert.equal(out.isSafe, true);
    assert.deepEqual(out.safeSequence, ['D1', 'D3', 'D4', 'D0', 'D2']);
    return 'Safe sequence: D1 -> D3 -> D4 -> D0 -> D2';
  });

  test('OSPP-BANK-02', 'Unsafe system state detected when resources insufficient', () => {
    const out = runBankersAlgorithm({
      available: [0, 0, 0],
      processes: [
        { id: 'D1', allocation: [1, 0, 0], max: [2, 1, 0] },
        { id: 'D2', allocation: [0, 1, 0], max: [1, 2, 0] }
      ]
    });
    assert.equal(out.isSafe, false);
    assert.deepEqual(out.unfinishedProcesses, ['D1', 'D2']);
    return 'Unsafe state detected; unfinished=[D1, D2]';
  });

  test('OSPP-BANK-03', 'Valid resource request granted when resulting state is safe', () => {
    const out = runBankersAlgorithm({
      ...safeFixture,
      request: { processId: 'D1', resources: [1, 0, 2] }
    });
    assert.equal(out.requestEvaluation.granted, true);
    assert.equal(out.requestEvaluation.resultingSafeSequence.length, 5);
    return 'Request [1,0,2] for D1 GRANTED';
  });

  test('OSPP-BANK-04', 'Resource request exceeding remaining Need is denied', () => {
    const out = runBankersAlgorithm({
      ...safeFixture,
      request: { processId: 'D3', resources: [1, 0, 0] } // D3 Need is [0,1,1]
    });
    assert.equal(out.requestEvaluation.granted, false);
    assert.match(out.requestEvaluation.reason, /Exceeded Maximum Claim/);
    return 'Denied: Request exceeded Need [0,1,1]';
  });

  test('OSPP-BANK-05', 'Resource request exceeding Available is denied', () => {
    const out = runBankersAlgorithm({
      ...safeFixture,
      request: { processId: 'D0', resources: [4, 0, 0] } // Available is [3,3,2]
    });
    assert.equal(out.requestEvaluation.granted, false);
    assert.match(out.requestEvaluation.reason, /Insufficient Available Resources/);
    return 'Denied: Request exceeded Available [3,3,2]';
  });

  test('OSPP-BANK-06', 'Invalid allocation > max throws error', () => {
    assert.throws(() => runBankersAlgorithm({
      available: [1, 1],
      processes: [{ id: 'BAD', allocation: [3, 0], max: [2, 1] }]
    }), /Allocation exceeds Max/);
    return 'Threw Allocation exceeds Max error';
  });

  test('OSPP-BANK-07', 'Zero resource values with zero need still safe', () => {
    const out = runBankersAlgorithm({
      available: [0, 0],
      processes: [{ id: 'Z1', allocation: [0, 0], max: [0, 0] }]
    });
    assert.equal(out.isSafe, true);
    assert.deepEqual(out.safeSequence, ['Z1']);
    return 'Zero-need process completed safely';
  });

  test('OSPP-BANK-08', 'Empty or inconsistent input matrices throw errors', () => {
    assert.throws(() => runBankersAlgorithm({ available: [], processes: safeFixture.processes }), /non-empty array/);
    assert.throws(() => runBankersAlgorithm({
      available: [1, 2, 3],
      processes: [{ id: 'MISMATCH', allocation: [1, 2], max: [1, 2, 3] }]
    }), /must match Available length/);
    return 'Empty and mismatched matrices rejected';
  });

  return results;
}

if (require.main === module) {
  const res = runTests();
  const failed = res.filter(r => r.status === 'FAIL');
  console.log(`Engine 1 (OSPP): ${res.length - failed.length}/${res.length} Passed`);
  if (failed.length) {
    console.error(failed);
    process.exit(1);
  }
}

module.exports = { runTests };
