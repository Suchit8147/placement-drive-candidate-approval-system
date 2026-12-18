/**
 * OSPP Engine - Implementation 4: Reader-Writer Synchronization
 *
 * Purpose:
 * Synchronizes concurrent access to placement records (candidate profiles,
 * application statuses, interview schedules, and results):
 *   - Readers (Recruiters): Multiple recruiters can read simultaneously when no
 *     writer is active.
 *   - Writer (Placement Coordinator): Exclusive access; waits until all active
 *     readers finish, and blocks all incoming readers until the update completes.
 *
 * Semaphores / Locks:
 *   - mutex (1/0): Protects readCount updates
 *   - rwMutex (1/0): Mutual exclusion between readers and writers
 *
 * Invariants:
 *   - If activeWriter !== null -> activeReaders.length === 0
 *   - If activeReaders.length > 0 -> activeWriter === null
 */

class ReaderWriterLock {
  constructor() {
    this.activeReaders = 0;
    this.activeWriter = false;
    this.waitingReaders = [];
    this.waitingWriters = [];
  }

  acquireRead() {
    if (!this.activeWriter && this.waitingWriters.length === 0) {
      this.activeReaders += 1;
      return Promise.resolve();
    }
    return new Promise(resolve => {
      this.waitingReaders.push(resolve);
    });
  }

  releaseRead() {
    if (this.activeReaders > 0) {
      this.activeReaders -= 1;
    }
    if (this.activeReaders === 0 && this.waitingWriters.length > 0) {
      this.activeWriter = true;
      const nextWriter = this.waitingWriters.shift();
      nextWriter();
    }
  }

  acquireWrite() {
    if (!this.activeWriter && this.activeReaders === 0) {
      this.activeWriter = true;
      return Promise.resolve();
    }
    return new Promise(resolve => {
      this.waitingWriters.push(resolve);
    });
  }

  releaseWrite() {
    this.activeWriter = false;
    if (this.waitingReaders.length > 0) {
      const readers = this.waitingReaders.splice(0);
      this.activeReaders += readers.length;
      readers.forEach(resolve => resolve());
    } else if (this.waitingWriters.length > 0) {
      this.activeWriter = true;
      const nextWriter = this.waitingWriters.shift();
      nextWriter();
    }
  }

  async withReadLock(task) {
    await this.acquireRead();
    try {
      return await task();
    } finally {
      this.releaseRead();
    }
  }

  async withWriteLock(task) {
    await this.acquireWrite();
    try {
      return await task();
    } finally {
      this.releaseWrite();
    }
  }
}

class ReaderWriterSimulation {
  constructor(resourceName = 'Placement Records (Profiles, Schedules & Results)') {
    this.resourceName = resourceName;
    this.reset();
  }

  reset() {
    this.mutex = 1;
    this.rwMutex = 1;
    this.readCount = 0;
    this.activeReaders = [];
    this.activeWriter = null;
    this.waitingReaders = [];
    this.waitingWriters = [];
    this.stepCounter = 1;
    this.logs = [
      {
        step: this.stepCounter++,
        action: 'RESET',
        actor: 'SYSTEM',
        role: 'SYSTEM',
        readCount: 0,
        mutex: 1,
        rwMutex: 1,
        activeReaders: [],
        activeWriter: null,
        waitingReaders: [],
        waitingWriters: [],
        message: `Initialized Reader-Writer Sync for '${this.resourceName}'. mutex=1, rwMutex=1, readCount=0.`
      }
    ];
    return this.getState();
  }

  _recordLog(action, actor, role, message) {
    this.logs.push({
      step: this.stepCounter++,
      action,
      actor,
      role,
      readCount: this.readCount,
      mutex: this.mutex,
      rwMutex: this.rwMutex,
      activeReaders: [...this.activeReaders],
      activeWriter: this.activeWriter,
      waitingReaders: [...this.waitingReaders],
      waitingWriters: [...this.waitingWriters],
      message
    });
  }

  startRead(readerId) {
    const id = String(readerId || '').trim();
    if (!id) {
      return { success: false, message: 'Reader ID (e.g., "Recruiter 1") is required.', state: this.getState() };
    }

    if (this.activeReaders.includes(id)) {
      const msg = `${id} is already reading '${this.resourceName}'.`;
      this._recordLog('READ_DUPLICATE_IGNORED', id, 'READER', msg);
      return { success: false, isDuplicate: true, message: msg, state: this.getState() };
    }

    if (this.waitingReaders.includes(id)) {
      const msg = `${id} is already waiting in the reader queue.`;
      this._recordLog('READ_ALREADY_QUEUED', id, 'READER', msg);
      return { success: false, isDuplicate: true, message: msg, state: this.getState() };
    }

    // If a writer is active or a writer is already waiting, reader waits
    if (this.activeWriter !== null || this.waitingWriters.length > 0) {
      this.waitingReaders.push(id);
      const reason = this.activeWriter
        ? `Coordinator '${this.activeWriter}' is updating records`
        : `Coordinator '${this.waitingWriters[0]}' is queued to write`;
      const msg = `${id} (Reader) must WAIT: ${reason}. Enqueued in waitingReaders.`;
      this._recordLog('READ_WAIT', id, 'READER', msg);
      return { success: true, action: 'WAIT', message: msg, state: this.getState() };
    }

    this.mutex = 0; // enter readCount critical section
    this.readCount += 1;
    if (this.readCount === 1) {
      this.rwMutex = 0; // first reader locks out writers
    }
    this.activeReaders.push(id);
    this.mutex = 1; // exit readCount critical section

    const msg = `${id} (Reader) started reading concurrently. readCount=${this.readCount}, rwMutex=${this.rwMutex}.`;
    this._recordLog('READ_START', id, 'READER', msg);
    return { success: true, action: 'READING', message: msg, state: this.getState() };
  }

  endRead(readerId) {
    const id = String(readerId || '').trim();
    if (!id) {
      return { success: false, message: 'Reader ID is required.', state: this.getState() };
    }

    const idx = this.activeReaders.indexOf(id);
    if (idx === -1) {
      const msg = `${id} is not currently an active reader.`;
      this._recordLog('READ_END_INVALID', id, 'READER', msg);
      return { success: false, message: msg, state: this.getState() };
    }

    this.mutex = 0;
    this.activeReaders.splice(idx, 1);
    this.readCount -= 1;

    let msg = `${id} finished reading. Remaining active readers: ${this.readCount}.`;
    if (this.readCount === 0) {
      this.rwMutex = 1;
      if (this.waitingWriters.length > 0) {
        const nextWriter = this.waitingWriters.shift();
        this.rwMutex = 0;
        this.activeWriter = nextWriter;
        msg += ` Last reader exited -> waiting writer '${nextWriter}' acquired exclusive write lock.`;
      } else {
        msg += ` Last reader exited -> rwMutex restored to 1.`;
      }
    }
    this.mutex = 1;

    this._recordLog('READ_END', id, 'READER', msg);
    return { success: true, action: 'READ_COMPLETED', message: msg, state: this.getState() };
  }

  startWrite(writerId = 'Placement Coordinator') {
    const id = String(writerId || '').trim() || 'Placement Coordinator';

    if (this.activeWriter === id) {
      const msg = `${id} already holds the exclusive write lock.`;
      this._recordLog('WRITE_DUPLICATE_IGNORED', id, 'WRITER', msg);
      return { success: false, isDuplicate: true, message: msg, state: this.getState() };
    }

    if (this.waitingWriters.includes(id)) {
      const msg = `${id} is already waiting in the writer queue.`;
      this._recordLog('WRITE_ALREADY_QUEUED', id, 'WRITER', msg);
      return { success: false, isDuplicate: true, message: msg, state: this.getState() };
    }

    if (this.activeWriter !== null || this.readCount > 0) {
      this.waitingWriters.push(id);
      const reason = this.activeWriter
        ? `writer '${this.activeWriter}' is active`
        : `${this.readCount} active reader(s) [${this.activeReaders.join(', ')}] are still reading`;
      const msg = `${id} (Writer) must WAIT: ${reason}. Enqueued in waitingWriters.`;
      this._recordLog('WRITE_WAIT', id, 'WRITER', msg);
      return { success: true, action: 'WAIT', message: msg, state: this.getState() };
    }

    this.rwMutex = 0;
    this.activeWriter = id;
    const msg = `${id} (Writer) acquired exclusive write lock (rwMutex=0). All readers blocked until update completes.`;
    this._recordLog('WRITE_START', id, 'WRITER', msg);
    return { success: true, action: 'WRITING', message: msg, state: this.getState() };
  }

  endWrite(writerId) {
    const id = String(writerId || this.activeWriter || '').trim();
    if (!this.activeWriter) {
      const msg = 'No active writer holds the lock.';
      this._recordLog('WRITE_END_INVALID', id || 'SYSTEM', 'WRITER', msg);
      return { success: false, message: msg, state: this.getState() };
    }

    if (id && this.activeWriter !== id) {
      const msg = `Cannot release write lock: held by '${this.activeWriter}', not '${id}'.`;
      this._recordLog('WRITE_END_DENIED', id, 'WRITER', msg);
      return { success: false, message: msg, state: this.getState() };
    }

    const finishedWriter = this.activeWriter;
    this.activeWriter = null;
    this.rwMutex = 1;

    let msg = `${finishedWriter} finished updating placement records and released write lock.`;

    if (this.waitingReaders.length > 0) {
      const grantedReaders = this.waitingReaders.splice(0);
      this.mutex = 0;
      this.readCount = grantedReaders.length;
      this.activeReaders.push(...grantedReaders);
      this.rwMutex = 0;
      this.mutex = 1;
      msg += ` Waiting readers [${grantedReaders.join(', ')}] admitted concurrently (readCount=${this.readCount}).`;
    } else if (this.waitingWriters.length > 0) {
      const nextWriter = this.waitingWriters.shift();
      this.rwMutex = 0;
      this.activeWriter = nextWriter;
      msg += ` Next waiting writer '${nextWriter}' acquired exclusive write lock.`;
    }

    this._recordLog('WRITE_END', finishedWriter, 'WRITER', msg);
    return { success: true, action: 'WRITE_COMPLETED', message: msg, state: this.getState() };
  }

  getState() {
    let resourceStatus = 'IDLE';
    if (this.activeWriter) {
      resourceStatus = `WRITING (${this.activeWriter})`;
    } else if (this.readCount > 0) {
      resourceStatus = `READING (${this.readCount} concurrent reader${this.readCount > 1 ? 's' : ''})`;
    }

    return {
      resourceName: this.resourceName,
      resourceStatus,
      mutex: this.mutex,
      rwMutex: this.rwMutex,
      readCount: this.readCount,
      activeReaders: [...this.activeReaders],
      activeWriter: this.activeWriter,
      waitingReaders: [...this.waitingReaders],
      waitingWriters: [...this.waitingWriters],
      logs: [...this.logs]
    };
  }
}

function runReaderWriterTimelineSimulation(events = []) {
  const sim = new ReaderWriterSimulation();
  const list = Array.isArray(events) && events.length > 0 ? events : [
    { role: 'READER', operation: 'START', actor: 'Recruiter 1 (Google)' },
    { role: 'READER', operation: 'START', actor: 'Recruiter 2 (Microsoft)' },
    { role: 'WRITER', operation: 'START', actor: 'Placement Coordinator' },
    { role: 'READER', operation: 'END', actor: 'Recruiter 1 (Google)' },
    { role: 'READER', operation: 'END', actor: 'Recruiter 2 (Microsoft)' },
    { role: 'READER', operation: 'START', actor: 'Recruiter 3 (Amazon)' },
    { role: 'WRITER', operation: 'END', actor: 'Placement Coordinator' },
    { role: 'READER', operation: 'END', actor: 'Recruiter 3 (Amazon)' }
  ];

  const timeline = [];
  for (const ev of list) {
    const role = String(ev.role || '').toUpperCase();
    const op = String(ev.operation || '').toUpperCase();
    const actor = ev.actor || (role === 'WRITER' ? 'Placement Coordinator' : 'Recruiter');

    let res;
    if (role === 'READER' && op === 'START') res = sim.startRead(actor);
    else if (role === 'READER' && op === 'END') res = sim.endRead(actor);
    else if (role === 'WRITER' && op === 'START') res = sim.startWrite(actor);
    else if (role === 'WRITER' && op === 'END') res = sim.endWrite(actor);
    else throw new Error(`Unsupported Reader-Writer event: ${role} ${op}`);

    timeline.push({
      role,
      operation: op,
      actor,
      outcome: res.action || (res.success ? 'OK' : 'BLOCKED'),
      message: res.message,
      readCount: res.state.readCount,
      rwMutex: res.state.rwMutex,
      activeReaders: res.state.activeReaders,
      activeWriter: res.state.activeWriter,
      waitingReaders: res.state.waitingReaders,
      waitingWriters: res.state.waitingWriters
    });
  }

  return {
    algorithm: 'Reader-Writer Synchronization (Semaphore / Mutex)',
    timeComplexity: 'O(1) per lock/unlock operation',
    spaceComplexity: 'O(R + W) for active and waiting reader/writer queues',
    finalState: sim.getState(),
    timeline
  };
}

function runReaderWriterTestSuite() {
  const sim = new ReaderWriterSimulation();
  const results = [];

  // Test 1: Multiple recruiters read concurrently
  sim.startRead('Recruiter 1');
  const t1 = sim.startRead('Recruiter 2');
  results.push({
    testId: 1,
    name: 'Multiple recruiters read concurrently',
    passed: t1.state.readCount === 2 && t1.state.activeReaders.length === 2 && t1.state.activeWriter === null,
    details: `readCount=${t1.state.readCount}, activeReaders=[${t1.state.activeReaders.join(', ')}]`
  });

  // Test 2: Writer waits while readers are active
  const t2 = sim.startWrite('Placement Coordinator');
  results.push({
    testId: 2,
    name: 'Writer waits until active readers finish',
    passed: t2.action === 'WAIT' && t2.state.activeWriter === null && t2.state.waitingWriters.includes('Placement Coordinator'),
    details: t2.message
  });

  // Test 3: Readers finish -> waiting writer automatically gets lock
  sim.endRead('Recruiter 1');
  const t3 = sim.endRead('Recruiter 2');
  results.push({
    testId: 3,
    name: 'Last reader releases lock to waiting writer',
    passed: t3.state.readCount === 0 && t3.state.activeWriter === 'Placement Coordinator',
    details: t3.message
  });

  // Test 4: Incoming reader waits while writer is active
  const t4 = sim.startRead('Recruiter 3');
  results.push({
    testId: 4,
    name: 'Reader waits while coordinator is updating',
    passed: t4.action === 'WAIT' && t4.state.activeReaders.length === 0 && t4.state.waitingReaders.includes('Recruiter 3'),
    details: t4.message
  });

  // Test 5: Writer finishes -> waiting reader enters
  const t5 = sim.endWrite('Placement Coordinator');
  results.push({
    testId: 5,
    name: 'Writer release wakes waiting readers',
    passed: t5.state.activeWriter === null && t5.state.activeReaders.includes('Recruiter 3') && t5.state.readCount === 1,
    details: t5.message
  });

  return {
    allPassed: results.every(r => r.passed),
    passedCount: results.filter(r => r.passed).length,
    totalTests: results.length,
    results
  };
}

const defaultReaderWriterSimulation = new ReaderWriterSimulation();
const sharedDataRWLock = new ReaderWriterLock();

module.exports = {
  ReaderWriterLock,
  ReaderWriterSimulation,
  defaultReaderWriterSimulation,
  sharedDataRWLock,
  runReaderWriterTimelineSimulation,
  runReaderWriterTestSuite
};
