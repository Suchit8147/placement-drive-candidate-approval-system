/**
 * OSPP Engine - Implementation 5: Multithreading Manager
 * Orchestrates 4 concurrent OS worker threads via Node.js worker_threads:
 *   Thread 1: Candidate Application Processing
 *   Thread 2: Candidate Approval Processing
 *   Thread 3: Placement Notification Processing
 *   Thread 4: Report Generation
 *
 * Uses SharedArrayBuffer + Atomics for mutex locking and event-based shutdown,
 * thread-safe message queues, deduplication guards, and Promise.all join().
 */

const path = require('path');
const { Worker } = require('worker_threads');

const WORKER_FILE = path.join(__dirname, 'multithreadingWorker.js');

class MultithreadingManager {
  constructor() {
    this.reset();
  }

  reset() {
    this.isRunning = false;
    this.startedAt = null;
    this.finishedAt = null;
    this.executionTimeMs = 0;
    this.sharedControlBuffer = new SharedArrayBuffer(8); // [0]=mutex, [1]=shutdownEvent
    this.sharedView = new Int32Array(this.sharedControlBuffer);
    this.workers = new Map();
    this.joinPromises = [];
    this.threadMeta = {
      ApplicationProcessorThread: { name: 'ApplicationProcessorThread', role: 'APPLICATION', threadId: null, status: 'Waiting', itemsProcessed: 0, error: null },
      ApprovalProcessorThread: { name: 'ApprovalProcessorThread', role: 'APPROVAL', threadId: null, status: 'Waiting', itemsProcessed: 0, error: null },
      NotificationProcessorThread: { name: 'NotificationProcessorThread', role: 'NOTIFICATION', threadId: null, status: 'Waiting', itemsProcessed: 0, error: null },
      ReportGeneratorThread: { name: 'ReportGeneratorThread', role: 'REPORT', threadId: null, status: 'Waiting', itemsProcessed: 0, error: null }
    };
    this.metrics = {
      applicationsProcessed: 0,
      approvalsProcessed: 0,
      notificationsGenerated: 0,
      reportStatus: 'Pending'
    };
    this.processedApplications = [];
    this.processedApprovals = [];
    this.generatedNotifications = [];
    this.report = null;
    this.logs = [];
    this.runCompletionPromise = null;
    return this.getStatus();
  }

  _appendLog(entry) {
    this.logs.push(entry);
    if (this.logs.length > 300) {
      this.logs.shift();
    }
  }

  _spawnWorker({ threadName, role, simulateError = false, initialApplications = [], reportSnapshot = [] }) {
    const worker = new Worker(WORKER_FILE, {
      workerData: {
        threadName,
        role,
        sharedControlBuffer: this.sharedControlBuffer,
        simulateError,
        initialApplications,
        reportSnapshot
      }
    });

    this.threadMeta[threadName].threadId = worker.threadId;
    this.threadMeta[threadName].status = 'Running';
    this.workers.set(threadName, worker);

    worker.on('message', (msg) => {
      if (!msg) return;
      if (msg.type === 'LOG') {
        this._appendLog({
          timestamp: msg.timestamp,
          threadName: msg.threadName,
          threadId: msg.threadId,
          role: msg.role,
          level: msg.level,
          message: msg.message
        });
      } else if (msg.type === 'STATUS') {
        const meta = this.threadMeta[msg.threadName];
        if (meta) {
          meta.status = msg.status;
          if (msg.itemsProcessed !== undefined) meta.itemsProcessed = msg.itemsProcessed;
          if (msg.error) meta.error = msg.error;
        }
      } else if (msg.type === 'APPLICATION_PROCESSED') {
        this.metrics.applicationsProcessed += 1;
        this.processedApplications.push(msg.item);
        const approvalWorker = this.workers.get('ApprovalProcessorThread');
        if (approvalWorker) {
          approvalWorker.postMessage({ type: 'ENQUEUE', item: msg.item });
        }
      } else if (msg.type === 'APPROVAL_PROCESSED') {
        this.metrics.approvalsProcessed += 1;
        this.processedApprovals.push(msg.item);
        const notifWorker = this.workers.get('NotificationProcessorThread');
        if (notifWorker) {
          notifWorker.postMessage({ type: 'ENQUEUE', item: msg.item });
        }
        const reportWorker = this.workers.get('ReportGeneratorThread');
        if (reportWorker) {
          reportWorker.postMessage({ type: 'ENQUEUE', item: msg.item });
        }
      } else if (msg.type === 'NOTIFICATION_GENERATED') {
        this.metrics.notificationsGenerated += 1;
        this.generatedNotifications.push(msg.notification);
      } else if (msg.type === 'REPORT_READY') {
        this.report = msg.report;
        this.metrics.reportStatus = 'Completed';
      } else if (msg.type === 'STAGE_DONE') {
        if (msg.role === 'APPLICATION') {
          const approvalWorker = this.workers.get('ApprovalProcessorThread');
          if (approvalWorker) approvalWorker.postMessage({ type: 'UPSTREAM_DONE' });
        } else if (msg.role === 'APPROVAL') {
          const notifWorker = this.workers.get('NotificationProcessorThread');
          if (notifWorker) notifWorker.postMessage({ type: 'UPSTREAM_DONE' });
          const reportWorker = this.workers.get('ReportGeneratorThread');
          if (reportWorker) reportWorker.postMessage({ type: 'UPSTREAM_DONE' });
        }
      } else if (msg.type === 'THREAD_ERROR') {
        const meta = this.threadMeta[msg.threadName];
        if (meta) {
          meta.status = 'Error';
          meta.error = msg.error;
        }
        // Unblock downstream threads if an upstream thread errored
        if (msg.role === 'APPLICATION') {
          const approvalWorker = this.workers.get('ApprovalProcessorThread');
          if (approvalWorker) approvalWorker.postMessage({ type: 'UPSTREAM_DONE' });
        } else if (msg.role === 'APPROVAL') {
          const notifWorker = this.workers.get('NotificationProcessorThread');
          if (notifWorker) notifWorker.postMessage({ type: 'UPSTREAM_DONE' });
          const reportWorker = this.workers.get('ReportGeneratorThread');
          if (reportWorker) reportWorker.postMessage({ type: 'UPSTREAM_DONE' });
        }
      }
    });

    const joinPromise = new Promise((resolve) => {
      worker.on('error', (err) => {
        const meta = this.threadMeta[threadName];
        if (meta) {
          meta.status = 'Error';
          meta.error = err.message;
        }
        this._appendLog({
          timestamp: new Date().toISOString(),
          threadName,
          threadId: meta ? meta.threadId : null,
          role,
          level: 'ERROR',
          message: `Uncaught worker error: ${err.message}`
        });
      });

      worker.on('exit', (code) => {
        const meta = this.threadMeta[threadName];
        if (meta && meta.status !== 'Error') {
          meta.status = 'Completed';
        }
        if (code !== 0 && meta && meta.status !== 'Error') {
          meta.status = 'Error';
          meta.error = `Worker exited with code ${code}`;
        }
        this.workers.delete(threadName);
        resolve({ threadName, code });
      });
    });

    this.joinPromises.push(joinPromise);
    return worker;
  }

  async start(applications = [], options = {}) {
    if (this.isRunning) {
      return {
        success: false,
        message: 'Multithreading pipeline is already running.',
        status: this.getStatus()
      };
    }

    this.reset();
    this.isRunning = true;
    this.startedAt = Date.now();
    this.metrics.reportStatus = 'Running';
    Atomics.store(this.sharedView, 0, 0);
    Atomics.store(this.sharedView, 1, 0);

    const simulateErrorRole = options.simulateErrorRole || null;
    const snapshot = Array.isArray(applications) ? applications : [];

    // Spawn downstream consumers first so queues are ready, then producer
    this._spawnWorker({
      threadName: 'ReportGeneratorThread',
      role: 'REPORT',
      simulateError: simulateErrorRole === 'REPORT',
      reportSnapshot: snapshot
    });
    this._spawnWorker({
      threadName: 'NotificationProcessorThread',
      role: 'NOTIFICATION',
      simulateError: simulateErrorRole === 'NOTIFICATION'
    });
    this._spawnWorker({
      threadName: 'ApprovalProcessorThread',
      role: 'APPROVAL',
      simulateError: simulateErrorRole === 'APPROVAL'
    });
    this._spawnWorker({
      threadName: 'ApplicationProcessorThread',
      role: 'APPLICATION',
      simulateError: simulateErrorRole === 'APPLICATION',
      initialApplications: snapshot
    });

    this.runCompletionPromise = Promise.all(this.joinPromises).then((results) => {
      this.finishedAt = Date.now();
      this.executionTimeMs = this.finishedAt - this.startedAt;
      this.isRunning = false;
      if (this.metrics.reportStatus === 'Running') {
        this.metrics.reportStatus = this.report ? 'Completed' : 'Stopped';
      }
      return results;
    });

    if (options.waitForCompletion) {
      await this.runCompletionPromise;
    }

    return {
      success: true,
      message: options.waitForCompletion
        ? 'All 4 worker threads completed execution.'
        : '4 background worker threads started concurrently.',
      status: this.getStatus()
    };
  }

  async stop() {
    if (!this.isRunning && this.workers.size === 0) {
      return {
        success: true,
        message: 'No active threads running.',
        status: this.getStatus()
      };
    }

    Atomics.store(this.sharedView, 1, 1);
    for (const worker of this.workers.values()) {
      worker.postMessage({ type: 'SHUTDOWN' });
    }

    if (this.runCompletionPromise) {
      await this.runCompletionPromise;
    }

    return {
      success: true,
      message: 'Controlled shutdown signal sent and all threads joined safely.',
      status: this.getStatus()
    };
  }

  getStatus() {
    const threads = Object.values(this.threadMeta);
    const activeThreads = threads.filter(t => t.status === 'Running' || t.status === 'Waiting').length;
    const elapsedMs = this.isRunning && this.startedAt
      ? Date.now() - this.startedAt
      : this.executionTimeMs;

    return {
      isRunning: this.isRunning,
      totalActiveThreads: this.isRunning ? activeThreads : 0,
      threads,
      metrics: {
        ...this.metrics,
        executionTimeMs: elapsedMs
      },
      report: this.report,
      notificationsSample: this.generatedNotifications.slice(-20),
      logs: [...this.logs]
    };
  }
}

async function runMultithreadingTestSuite(sampleApplications = null) {
  const baseApps = sampleApplications || [
    { id: 1, student_id: 1, user_id: 2, student_name: 'Aarav Sharma', usn: '1MS21CS001', student_dept: 'Computer Science', cgpa: 8.95, min_cgpa: 8.0, eligible_branches: 'Computer Science, Information Science', is_eligible: true, drive_title: 'Google Campus Drive', company_name: 'Google India', status: 'applied' },
    { id: 2, student_id: 2, user_id: 3, student_name: 'Diya Patel', usn: '1MS21CS042', student_dept: 'Information Science', cgpa: 9.15, min_cgpa: 8.0, eligible_branches: 'Computer Science, Information Science', is_eligible: true, drive_title: 'Google Campus Drive', company_name: 'Google India', status: 'shortlisted' },
    { id: 3, student_id: 3, user_id: 4, student_name: 'Rohan Verma', usn: '1MS21EC015', student_dept: 'Electronics', cgpa: 7.80, min_cgpa: 8.0, eligible_branches: 'All', is_eligible: true, drive_title: 'Google Campus Drive', company_name: 'Google India', status: 'applied' }
  ];

  const results = [];

  // Scenarios 1-5: Concurrent apps, approvals, notifications, report generation, mutex shared state
  const mgr1 = new MultithreadingManager();
  const res1 = await mgr1.start(baseApps, { waitForCompletion: true });
  const s1 = res1.status;
  results.push({
    scenario: '1-5. Concurrent applications, approvals, notifications, report & mutex safety',
    passed: s1.metrics.applicationsProcessed === 3
      && s1.metrics.approvalsProcessed === 3
      && s1.metrics.notificationsGenerated === 3
      && s1.metrics.reportStatus === 'Completed'
      && s1.report && s1.report.totalApplications === 3,
    details: `apps=${s1.metrics.applicationsProcessed}, approvals=${s1.metrics.approvalsProcessed}, notifs=${s1.metrics.notificationsGenerated}, report=${s1.metrics.reportStatus}`
  });

  // Scenario 6: Duplicate processing prevention
  const mgrDup = new MultithreadingManager();
  const dupApps = [...baseApps, { ...baseApps[0] }, { ...baseApps[1] }];
  const resDup = await mgrDup.start(dupApps, { waitForCompletion: true });
  results.push({
    scenario: '6. Prevention of duplicate processing',
    passed: resDup.status.metrics.applicationsProcessed === 3 && resDup.status.metrics.approvalsProcessed === 3,
    details: `input=${dupApps.length} (with 2 duplicates), processed=${resDup.status.metrics.applicationsProcessed}`
  });

  // Scenario 7: Thread shutdown and restart
  const mgrRestart = new MultithreadingManager();
  await mgrRestart.start(baseApps, { waitForCompletion: false });
  const stopped = await mgrRestart.stop();
  const restarted = await mgrRestart.start(baseApps, { waitForCompletion: true });
  results.push({
    scenario: '7. Thread shutdown and restart',
    passed: stopped.success && !stopped.status.isRunning && restarted.status.metrics.applicationsProcessed === 3,
    details: `stoppedRunning=${stopped.status.isRunning}, restartedApps=${restarted.status.metrics.applicationsProcessed}`
  });

  // Scenario 8: Empty application queue
  const mgrEmpty = new MultithreadingManager();
  const resEmpty = await mgrEmpty.start([], { waitForCompletion: true });
  results.push({
    scenario: '8. Empty application queue',
    passed: resEmpty.status.metrics.applicationsProcessed === 0
      && resEmpty.status.metrics.approvalsProcessed === 0
      && resEmpty.status.metrics.notificationsGenerated === 0
      && resEmpty.status.metrics.reportStatus === 'Completed',
    details: `apps=0, report=${resEmpty.status.metrics.reportStatus}`
  });

  // Scenario 9: Exception occurring inside an individual thread
  const mgrErr = new MultithreadingManager();
  const resErr = await mgrErr.start(baseApps, { waitForCompletion: true, simulateErrorRole: 'NOTIFICATION' });
  const notifMeta = resErr.status.threads.find(t => t.role === 'NOTIFICATION');
  const reportMeta = resErr.status.threads.find(t => t.role === 'REPORT');
  results.push({
    scenario: '9. Exception handling inside an individual thread',
    passed: notifMeta && notifMeta.status === 'Error' && reportMeta && reportMeta.status === 'Completed',
    details: `notifStatus=${notifMeta ? notifMeta.status : 'none'}, reportStatus=${reportMeta ? reportMeta.status : 'none'}`
  });

  return {
    allPassed: results.every(r => r.passed),
    passedCount: results.filter(r => r.passed).length,
    totalScenarios: results.length,
    results
  };
}

const defaultMultithreadingManager = new MultithreadingManager();

module.exports = {
  MultithreadingManager,
  defaultMultithreadingManager,
  runMultithreadingTestSuite
};
