/**
 * OSPP Engine - Implementation 3: Candidate Approval Synchronization (Binary Semaphore / Mutex)
 * Purpose: Prevents race conditions (lost updates / double-approvals) when multiple concurrent
 *          reviewers (HR, Admin, Interviewer) attempt to mutate the same candidate's approval state.
 * Operations:
 *   - wait(S) / P(S): If S > 0, decrement S and enter critical section; else block in FIFO wait queue.
 *   - signal(S) / V(S): Increment S (or wake next blocked thread from wait queue).
 */

class BinarySemaphore {
  constructor(initialValue = 1) {
    this.value = initialValue; // 1 = unlocked, 0 = locked
    this.owner = null;
    this.waitQueue = [];
  }

  /**
   * P() / wait() operation
   */
  wait(actorId) {
    if (this.value === 1) {
      this.value = 0;
      this.owner = actorId;
      return { acquired: true, semaphoreValue: this.value, queued: false };
    }
    this.waitQueue.push(actorId);
    return {
      acquired: false,
      semaphoreValue: this.value,
      queued: true,
      queuePosition: this.waitQueue.length
    };
  }

  /**
   * V() / signal() operation
   */
  signal(actorId) {
    if (this.owner !== actorId) {
      throw new Error(`Mutex ownership violation: '${actorId}' cannot release lock held by '${this.owner}'.`);
    }

    if (this.waitQueue.length > 0) {
      const nextActor = this.waitQueue.shift();
      this.owner = nextActor;
      // Semaphore remains 0 because ownership transfers directly to next waiting thread
      return { released: true, handedOffTo: nextActor, semaphoreValue: 0 };
    }

    this.value = 1;
    this.owner = null;
    return { released: true, handedOffTo: null, semaphoreValue: 1 };
  }
}

/**
 * Simulates concurrent candidate approval requests synchronized via Binary Semaphore Mutex.
 * @param {Object} params
 * @param {string|number} params.candidateId - Target student/application ID
 * @param {string} [params.resourceKey] - Optional custom lock key
 * @param {Array<{id: string, role?: string, targetStatus?: string, arrivalOrder?: number}>} params.approvers
 */
function simulateCandidateApprovalSync({
  candidateId = 'APP-101',
  resourceKey = null,
  approvers = []
} = {}) {
  if (!Array.isArray(approvers) || approvers.length === 0) {
    throw new Error('Approvers list must be a non-empty array.');
  }

  const lockKey = resourceKey || `candidate_approval:${candidateId}`;
  const mutex = new BinarySemaphore(1);

  const actors = approvers.map((a, idx) => ({
    id: String(a.id || a.actorId || `Actor-${idx + 1}`),
    role: String(a.role || 'hr'),
    targetStatus: String(a.targetStatus || 'shortlisted'),
    arrivalOrder: Number.isFinite(Number(a.arrivalOrder)) ? Number(a.arrivalOrder) : idx + 1
  }));

  // Sort by arrivalOrder ascending
  actors.sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  const timeline = [];
  const criticalSectionOrder = [];
  let currentCandidateStatus = 'applied';
  let statusCommitted = false;
  let step = 1;

  // Phase 1: All concurrent threads attempt wait(mutex)
  const activeHolders = [];
  for (const actor of actors) {
    const res = mutex.wait(actor.id);
    if (res.acquired) {
      activeHolders.push(actor);
      timeline.push({
        step: step++,
        actor: actor.id,
        role: actor.role,
        operation: 'wait(mutex) [P]',
        semaphoreValue: res.semaphoreValue,
        state: 'LOCK_ACQUIRED',
        detail: `[${actor.id}] acquired mutex on '${lockKey}' (S: 1 -> 0). Entering critical section.`
      });
    } else {
      timeline.push({
        step: step++,
        actor: actor.id,
        role: actor.role,
        operation: 'wait(mutex) [P]',
        semaphoreValue: res.semaphoreValue,
        state: 'BLOCKED_IN_QUEUE',
        detail: `[${actor.id}] blocked on '${lockKey}' (S=0, held by ${mutex.owner}). Added to wait queue (pos ${res.queuePosition}).`
      });
    }
  }

  // Phase 2: Sequential critical section execution & signal(mutex) handoff
  let currentActor = activeHolders[0] || null;
  while (currentActor) {
    const previousStatus = currentCandidateStatus;
    let actionTaken = '';

    if (!statusCommitted) {
      currentCandidateStatus = currentActor.targetStatus;
      statusCommitted = true;
      actionTaken = `Updated status '${previousStatus}' -> '${currentCandidateStatus}'`;
    } else {
      actionTaken = `Observed status already committed ('${currentCandidateStatus}'); skipped duplicate write (idempotent guard)`;
    }

    criticalSectionOrder.push({
      actor: currentActor.id,
      role: currentActor.role,
      requestedStatus: currentActor.targetStatus,
      resultingStatus: currentCandidateStatus,
      action: actionTaken
    });

    timeline.push({
      step: step++,
      actor: currentActor.id,
      role: currentActor.role,
      operation: 'CRITICAL_SECTION',
      semaphoreValue: mutex.value,
      state: 'EXECUTING',
      detail: `[${currentActor.id}] inside critical section: ${actionTaken}.`
    });

    const sig = mutex.signal(currentActor.id);
    if (sig.handedOffTo) {
      timeline.push({
        step: step++,
        actor: currentActor.id,
        role: currentActor.role,
        operation: 'signal(mutex) [V]',
        semaphoreValue: sig.semaphoreValue,
        state: 'HANDOFF',
        detail: `[${currentActor.id}] exited critical section and woke queued [${sig.handedOffTo}].`
      });
      currentActor = actors.find(a => a.id === sig.handedOffTo) || null;
    } else {
      timeline.push({
        step: step++,
        actor: currentActor.id,
        role: currentActor.role,
        operation: 'signal(mutex) [V]',
        semaphoreValue: sig.semaphoreValue,
        state: 'UNLOCKED',
        detail: `[${currentActor.id}] released mutex on '${lockKey}' (S: 0 -> 1). Queue empty.`
      });
      currentActor = null;
    }
  }

  return {
    algorithm: 'Binary Semaphore / Mutex Synchronization (P/V Operations)',
    resourceKey: lockKey,
    initialSemaphoreValue: 1,
    finalSemaphoreValue: mutex.value,
    totalConcurrentRequests: actors.length,
    raceConditionPrevented: true,
    finalCandidateStatus: currentCandidateStatus,
    committedBy: criticalSectionOrder[0] ? criticalSectionOrder[0].actor : null,
    criticalSectionOrder,
    timeline
  };
}

module.exports = {
  BinarySemaphore,
  simulateCandidateApprovalSync
};
