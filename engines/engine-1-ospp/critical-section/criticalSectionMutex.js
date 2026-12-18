/**
 * OSPP Engine - Critical Section Synchronization (Mutex Lock)
 *
 * Purpose:
 * Protects candidate placement status updates inside a strict Critical Section
 * so that when multiple placement coordinators attempt to update the same
 * candidate/application simultaneously (e.g., 'in_progress' -> 'selected' vs
 * 'rejected'), only one coordinator enters the critical section at a time.
 *
 * Properties Guaranteed:
 *   1. Mutual Exclusion: At most one coordinator executes inside CS per resourceKey.
 *   2. Progress & Bounded Waiting: FIFO queue wakes the next waiting coordinator.
 *   3. Exception-Safe Release: try/finally guarantees lock release on failure.
 */

class CriticalSectionMutex {
  constructor() {
    this.locks = new Map(); // resourceKey -> { locked: boolean, owner: string|null, waiters: Array<{ actor, resolve }> }
    this.logs = [];
    this.stepCounter = 1;
  }

  _getEntry(resourceKey) {
    if (!this.locks.has(resourceKey)) {
      this.locks.set(resourceKey, { locked: false, owner: null, waiters: [] });
    }
    return this.locks.get(resourceKey);
  }

  _log(action, resourceKey, actor, message) {
    const entry = {
      step: this.stepCounter++,
      timestamp: new Date().toISOString(),
      action,
      resourceKey,
      actor,
      message
    };
    this.logs.push(entry);
    if (this.logs.length > 200) {
      this.logs.shift();
    }
    return entry;
  }

  async acquire(resourceKey, actor = 'Placement Coordinator') {
    const entry = this._getEntry(resourceKey);

    if (!entry.locked) {
      entry.locked = true;
      entry.owner = actor;
      this._log('ACQUIRE_LOCK', resourceKey, actor, `${actor} acquired mutex lock on ${resourceKey}.`);
      return { waited: false, waitedBehind: null };
    }

    const blockingOwner = entry.owner;
    this._log(
      'WAIT_FOR_LOCK',
      resourceKey,
      actor,
      `${actor} must WAIT: ${resourceKey} is currently locked by ${blockingOwner}.`
    );

    await new Promise((resolve) => {
      entry.waiters.push({ actor, resolve });
    });

    entry.owner = actor;
    this._log(
      'ACQUIRE_AFTER_WAIT',
      resourceKey,
      actor,
      `${actor} woke up and acquired mutex lock on ${resourceKey}.`
    );
    return { waited: true, waitedBehind: blockingOwner };
  }

  release(resourceKey, actor = 'Placement Coordinator') {
    const entry = this._getEntry(resourceKey);
    if (!entry.locked) return;

    this._log('RELEASE_LOCK', resourceKey, actor, `${actor} exited Critical Section and released lock on ${resourceKey}.`);

    if (entry.waiters.length > 0) {
      const next = entry.waiters.shift();
      entry.owner = next.actor;
      next.resolve();
    } else {
      entry.locked = false;
      entry.owner = null;
      this.locks.delete(resourceKey);
    }
  }

  async runInCriticalSection(resourceKey, actor, criticalSectionFn) {
    const lockInfo = await this.acquire(resourceKey, actor);
    this._log('ENTER_CRITICAL_SECTION', resourceKey, actor, `${actor} entered Critical Section for ${resourceKey}.`);

    try {
      const result = await criticalSectionFn(lockInfo);
      this._log('EXIT_CRITICAL_SECTION', resourceKey, actor, `${actor} completed update inside Critical Section for ${resourceKey}.`);
      return { result, lockInfo };
    } finally {
      this.release(resourceKey, actor);
    }
  }

  getLogs() {
    return [...this.logs];
  }

  getActiveLocks() {
    const active = [];
    for (const [resourceKey, entry] of this.locks.entries()) {
      active.push({
        resourceKey,
        locked: entry.locked,
        owner: entry.owner,
        waitingCount: entry.waiters.length,
        waitingActors: entry.waiters.map(w => w.actor)
      });
    }
    return active;
  }
}

async function simulateConcurrentStatusUpdates(candidateRecord = null, updates = null) {
  const mutex = new CriticalSectionMutex();
  const sharedCandidate = {
    applicationId: (candidateRecord && candidateRecord.applicationId) || 1,
    studentName: (candidateRecord && candidateRecord.studentName) || 'Aarav Sharma',
    usn: (candidateRecord && candidateRecord.usn) || '1MS21CS001',
    status: (candidateRecord && candidateRecord.initialStatus) || 'Interview Scheduled',
    updatedBy: 'System',
    history: []
  };

  const requests = Array.isArray(updates) && updates.length >= 2 ? updates : [
    { coordinator: 'Coordinator A', newStatus: 'Selected', holdMs: 25 },
    { coordinator: 'Coordinator B', newStatus: 'Rejected', holdMs: 10 }
  ];

  const resourceKey = `application:${sharedCandidate.applicationId}`;
  let activeInsideCS = 0;
  let overlapDetected = false;

  const promises = requests.map((req) =>
    mutex.runInCriticalSection(resourceKey, req.coordinator, async (lockInfo) => {
      activeInsideCS += 1;
      if (activeInsideCS > 1) {
        overlapDetected = true;
      }

      const previousStatus = sharedCandidate.status;
      if (req.holdMs) {
        await new Promise(r => setTimeout(r, req.holdMs));
      }

      sharedCandidate.status = req.newStatus;
      sharedCandidate.updatedBy = req.coordinator;
      sharedCandidate.history.push({
        coordinator: req.coordinator,
        fromStatus: previousStatus,
        toStatus: req.newStatus,
        waited: lockInfo.waited,
        waitedBehind: lockInfo.waitedBehind
      });

      activeInsideCS -= 1;
      return { coordinator: req.coordinator, fromStatus: previousStatus, toStatus: req.newStatus };
    })
  );

  await Promise.all(promises);

  return {
    algorithm: 'Critical Section Synchronization (Mutex Lock)',
    mutualExclusionPreserved: !overlapDetected,
    timeComplexity: 'O(1) per lock acquire/release',
    spaceComplexity: 'O(k) where k is number of active/waiting coordinators',
    finalCandidateState: sharedCandidate,
    executionLogs: mutex.getLogs()
  };
}

const candidateStatusMutex = new CriticalSectionMutex();

module.exports = {
  CriticalSectionMutex,
  candidateStatusMutex,
  simulateConcurrentStatusUpdates
};
