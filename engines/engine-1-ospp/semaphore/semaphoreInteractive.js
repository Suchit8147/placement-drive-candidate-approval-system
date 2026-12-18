/**
 * OSPP Engine - Implementation 3: Semaphore / Mutual Exclusion (Mutex)
 * * Purpose:
 * Demonstrates mutual exclusion for shared resource allocation (Interview Room Booking)
 * during concurrent placement drives using Dijkstra's counting / binary semaphore semantics:
 *   - wait(S)   [P operation]: decrements semaphore or enqueues process if resource is busy
 *   - signal(S) [V operation]: dequeues waiting process or increments semaphore to 1
 * * Mathematical Invariant:
 *   mutex ∈ {0, 1}
 *   mutex + |waiting_queue| ≥ 0
 *   At most one administrator owns the critical section at any time.
 */

class SemaphoreSimulation {
  constructor(resourceName = 'Interview Room Booking') {
    this.resourceName = resourceName;
    this.reset();
  }

  /**
   * Resets simulation to initial idle state:
   * Semaphore = 1, Queue empty, Resource Available
   */
  reset() {
    this.semaphore = 1;
    this.resourceStatus = 'AVAILABLE'; // 'AVAILABLE' | 'LOCKED'
    this.currentOwner = null;           // 'Admin A' | 'Admin B' | null
    this.waitingQueue = [];             // FIFO array of waiting administrator IDs
    this.processStates = {
      'Admin A': 'AVAILABLE',
      'Admin B': 'AVAILABLE'
    };
    this.stepCounter = 1;
    this.logs = [
      {
        step: this.stepCounter++,
        action: 'RESET',
        processId: 'SYSTEM',
        semaphoreBefore: 1,
        semaphoreAfter: 1,
        resourceStatus: 'AVAILABLE',
        currentOwner: null,
        waitingQueue: [],
        message: `Simulation initialized: Semaphore = 1. Shared Resource '${this.resourceName}' is AVAILABLE. Queue is empty.`
      }
    ];
    return this.getState();
  }

  /**
   * wait(semaphore):
   *   if semaphore == 1:
   *       semaphore = 0
   *       acquire resource
   *   else:
   *       add process to waiting queue
   */
  wait(processId) {
    if (!processId || typeof processId !== 'string') {
      return { success: false, message: 'Invalid processId. Expected administrator ID (e.g., "Admin A").', state: this.getState() };
    }

    const trimmedId = processId.trim();

    // Guard: Duplicate Request by current lock holder
    if (this.currentOwner === trimmedId) {
      const warningMsg = `Duplicate Request: ${trimmedId} already holds the lock on '${this.resourceName}'. Redundant acquire blocked safely.`;
      this.logs.push({
        step: this.stepCounter++,
        action: 'WAIT_DUPLICATE_IGNORED',
        processId: trimmedId,
        semaphoreBefore: this.semaphore,
        semaphoreAfter: this.semaphore,
        resourceStatus: this.resourceStatus,
        currentOwner: this.currentOwner,
        waitingQueue: [...this.waitingQueue],
        message: warningMsg
      });
      return {
        success: false,
        isDuplicate: true,
        message: warningMsg,
        state: this.getState()
      };
    }

    // Guard: Process already waiting in queue
    if (this.waitingQueue.includes(trimmedId)) {
      const warningMsg = `Duplicate Request: ${trimmedId} is already in the waiting queue. Position preserved.`;
      this.logs.push({
        step: this.stepCounter++,
        action: 'WAIT_ALREADY_QUEUED',
        processId: trimmedId,
        semaphoreBefore: this.semaphore,
        semaphoreAfter: this.semaphore,
        resourceStatus: this.resourceStatus,
        currentOwner: this.currentOwner,
        waitingQueue: [...this.waitingQueue],
        message: warningMsg
      });
      return {
        success: false,
        isDuplicate: true,
        message: warningMsg,
        state: this.getState()
      };
    }

    const semBefore = this.semaphore;

    // Critical section available (S == 1)
    if (this.semaphore === 1) {
      this.semaphore = 0;
      this.currentOwner = trimmedId;
      this.resourceStatus = 'LOCKED';
      this.processStates[trimmedId] = 'LOCKED';

      const logMsg = `wait(S): Semaphore was 1 -> decremented to 0. Mutual exclusion granted to ${trimmedId}. Room is now LOCKED.`;
      this.logs.push({
        step: this.stepCounter++,
        action: 'ACQUIRE_LOCK',
        processId: trimmedId,
        semaphoreBefore: semBefore,
        semaphoreAfter: this.semaphore,
        resourceStatus: this.resourceStatus,
        currentOwner: this.currentOwner,
        waitingQueue: [...this.waitingQueue],
        message: logMsg
      });

      return {
        success: true,
        action: 'ACQUIRE',
        message: `${trimmedId} successfully acquired the lock on '${this.resourceName}'.`,
        state: this.getState()
      };
    }

    // Critical section locked (S == 0) -> enqueue
    this.waitingQueue.push(trimmedId);
    this.processStates[trimmedId] = 'WAITING';

    const logMsg = `wait(S): Semaphore is 0 (Locked by ${this.currentOwner}). ${trimmedId} cannot acquire room and is placed into WAITING queue (Queue: [${this.waitingQueue.join(', ')}]).`;
    this.logs.push({
      step: this.stepCounter++,
      action: 'QUEUE_WAIT',
      processId: trimmedId,
      semaphoreBefore: semBefore,
      semaphoreAfter: this.semaphore,
      resourceStatus: this.resourceStatus,
      currentOwner: this.currentOwner,
      waitingQueue: [...this.waitingQueue],
      message: logMsg
    });

    return {
      success: true,
      action: 'WAIT',
      message: `${trimmedId} must wait. Added to FIFO waiting queue behind ${this.currentOwner}.`,
      state: this.getState()
    };
  }

  /**
   * signal(semaphore):
   *   if waiting queue is not empty:
   *       allow next waiting process to acquire resource
   *   else:
   *       semaphore = 1
   *       release resource
   */
  signal(releasingProcessId = null) {
    const semBefore = this.semaphore;

    // Guard: Releasing when resource is already free
    if (this.currentOwner === null && this.semaphore === 1) {
      const errMsg = `Invalid Action: Cannot release room because '${this.resourceName}' is already free and not owned by any administrator.`;
      this.logs.push({
        step: this.stepCounter++,
        action: 'RELEASE_ERROR',
        processId: releasingProcessId || 'UNKNOWN',
        semaphoreBefore: semBefore,
        semaphoreAfter: semBefore,
        resourceStatus: this.resourceStatus,
        currentOwner: null,
        waitingQueue: [...this.waitingQueue],
        message: errMsg
      });
      return {
        success: false,
        isError: true,
        message: errMsg,
        state: this.getState()
      };
    }

    const previousOwner = this.currentOwner;

    // Optional Guard: verify releasingProcessId matches owner if specified
    if (releasingProcessId && releasingProcessId !== previousOwner) {
      const errMsg = `Permission Denied: ${releasingProcessId} attempted to release room owned by ${previousOwner}. Only the current owner can signal release.`;
      this.logs.push({
        step: this.stepCounter++,
        action: 'RELEASE_DENIED',
        processId: releasingProcessId,
        semaphoreBefore: semBefore,
        semaphoreAfter: semBefore,
        resourceStatus: this.resourceStatus,
        currentOwner: previousOwner,
        waitingQueue: [...this.waitingQueue],
        message: errMsg
      });
      return {
        success: false,
        isError: true,
        message: errMsg,
        state: this.getState()
      };
    }

    // Case A: Waiting queue is NOT empty -> dequeue next process immediately
    if (this.waitingQueue.length > 0) {
      const nextProcess = this.waitingQueue.shift();
      this.currentOwner = nextProcess;
      this.processStates[previousOwner] = 'COMPLETED';
      this.processStates[nextProcess] = 'LOCKED';
      this.semaphore = 0; // Remains 0 as ownership is directly transferred
      this.resourceStatus = 'LOCKED';

      const logMsg = `signal(S): ${previousOwner} released lock. Next queued administrator (${nextProcess}) immediately acquires mutual exclusion. Semaphore remains 0.`;
      this.logs.push({
        step: this.stepCounter++,
        action: 'HANDOVER_LOCK',
        processId: previousOwner,
        newOwner: nextProcess,
        semaphoreBefore: semBefore,
        semaphoreAfter: this.semaphore,
        resourceStatus: this.resourceStatus,
        currentOwner: this.currentOwner,
        waitingQueue: [...this.waitingQueue],
        message: logMsg
      });

      return {
        success: true,
        action: 'HANDOVER',
        message: `${previousOwner} released room. Lock transferred to ${nextProcess}.`,
        state: this.getState()
      };
    }

    // Case B: Waiting queue is empty -> resource returns to free
    this.processStates[previousOwner] = 'COMPLETED';
    this.currentOwner = null;
    this.semaphore = 1;
    this.resourceStatus = 'AVAILABLE';

    const logMsg = `signal(S): ${previousOwner} released lock. Waiting queue is empty. Semaphore restored to 1. Shared Resource '${this.resourceName}' is now AVAILABLE.`;
    this.logs.push({
      step: this.stepCounter++,
      action: 'RELEASE_FREE',
      processId: previousOwner,
      semaphoreBefore: semBefore,
      semaphoreAfter: this.semaphore,
      resourceStatus: this.resourceStatus,
      currentOwner: null,
      waitingQueue: [],
      message: logMsg
    });

    return {
      success: true,
      action: 'RELEASE',
      message: `${previousOwner} released room. Resource is now AVAILABLE (Semaphore = 1).`,
      state: this.getState()
    };
  }

  /**
   * Returns current snapshot of simulation state
   */
  getState() {
    return {
      resourceName: this.resourceName,
      semaphore: this.semaphore,
      resourceStatus: this.resourceStatus,
      currentOwner: this.currentOwner,
      waitingQueue: [...this.waitingQueue],
      processStates: { ...this.processStates },
      totalSteps: this.logs.length,
      recentLogs: this.logs.slice(-15)
    };
  }
}

// Singleton simulation instance for default backend API session
const defaultSimulation = new SemaphoreSimulation('Interview Room Booking (Cabin-101)');

/**
 * Automated test suite covering the 6 specific required scenarios
 */
function runSemaphoreTestSuite() {
  const sim = new SemaphoreSimulation('Test Room');
  const results = [];

  // Test 1: Admin A requests an available room. Expected: Admin A acquires it.
  const t1 = sim.wait('Admin A');
  results.push({
    testId: 1,
    name: 'Admin A requests available room',
    expected: 'Acquired (S=0, Owner=Admin A)',
    passed: t1.success && sim.semaphore === 0 && sim.currentOwner === 'Admin A' && sim.resourceStatus === 'LOCKED',
    details: t1.message
  });

  // Test 2: Admin B requests while Admin A owns it. Expected: Admin B waits.
  const t2 = sim.wait('Admin B');
  results.push({
    testId: 2,
    name: 'Admin B requests while Admin A owns it',
    expected: 'Waiting (S=0, Queue=[Admin B])',
    passed: t2.success && t2.action === 'WAIT' && sim.waitingQueue.includes('Admin B') && sim.currentOwner === 'Admin A',
    details: t2.message
  });

  // Test 3: Admin A releases the room. Expected: Admin B acquires it.
  const t3 = sim.signal('Admin A');
  results.push({
    testId: 3,
    name: 'Admin A releases the room',
    expected: 'Transferred to Admin B (Owner=Admin B, Queue empty)',
    passed: t3.success && t3.action === 'HANDOVER' && sim.currentOwner === 'Admin B' && sim.waitingQueue.length === 0,
    details: t3.message
  });

  // Test 4: Admin B requests twice. Expected: Duplicate request handled safely.
  const t4 = sim.wait('Admin B');
  results.push({
    testId: 4,
    name: 'Duplicate request by current owner',
    expected: 'Duplicate handled safely without state corruption',
    passed: !t4.success && t4.isDuplicate === true && sim.currentOwner === 'Admin B',
    details: t4.message
  });

  // Test 5: Release clicked when room is released twice / unowned.
  sim.signal('Admin B'); // Release Admin B -> now empty
  const t5 = sim.signal('Admin B'); // Second release when empty
  results.push({
    testId: 5,
    name: 'Release when no administrator owns the room',
    expected: 'Clear error reported',
    passed: !t5.success && t5.isError === true && sim.semaphore === 1,
    details: t5.message
  });

  // Test 6: Reset clicked. Expected: Semaphore returns to 1, room available, queue empty.
  sim.wait('Admin A'); // Make it busy
  sim.wait('Admin B'); // Add to queue
  const t6 = sim.reset();
  results.push({
    testId: 6,
    name: 'Reset simulation',
    expected: 'Semaphore returns to 1, room available, queue cleared',
    passed: t6.semaphore === 1 && t6.resourceStatus === 'AVAILABLE' && t6.currentOwner === null && t6.waitingQueue.length === 0,
    details: 'Reset completed successfully'
  });

  const passedCount = results.filter(r => r.passed).length;
  return {
    totalTests: results.length,
    passedCount,
    allPassed: passedCount === results.length,
    results
  };
}

module.exports = {
  SemaphoreSimulation,
  defaultSimulation,
  runSemaphoreTestSuite
};
