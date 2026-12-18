/**
 * OSPP Engine - Implementation 5 Worker Script (Real OS Thread via worker_threads)
 * Executes one of four specialized placement background worker roles:
 *   1. ApplicationProcessorThread
 *   2. ApprovalProcessorThread
 *   3. NotificationProcessorThread
 *   4. ReportGeneratorThread
 */

const { parentPort, workerData, threadId } = require('worker_threads');

const {
  threadName,
  role,
  sharedControlBuffer,
  simulateError = false,
  initialApplications = [],
  reportSnapshot = []
} = workerData;

// Shared Int32Array indices:
//   [0] = mutex lock (0 = unlocked, 1 = locked)
//   [1] = shutdown event flag (0 = running, 1 = shutdown requested)
const sharedView = new Int32Array(sharedControlBuffer);

function acquireMutex() {
  while (Atomics.compareExchange(sharedView, 0, 0, 1) !== 0) {
    // Wait briefly until lock holder releases mutex
    Atomics.wait(sharedView, 0, 1, 5);
  }
}

function releaseMutex() {
  Atomics.store(sharedView, 0, 0);
  Atomics.notify(sharedView, 0, 1);
}

function isShutdownRequested() {
  return Atomics.load(sharedView, 1) === 1;
}

function log(message, level = 'INFO') {
  parentPort.postMessage({
    type: 'LOG',
    threadName,
    threadId,
    role,
    level,
    timestamp: new Date().toISOString(),
    message
  });
}

function sendStatus(status, extra = {}) {
  parentPort.postMessage({
    type: 'STATUS',
    threadName,
    threadId,
    role,
    status,
    ...extra
  });
}

function checkEligibility(app) {
  const cgpa = Number(app.cgpa !== undefined ? app.cgpa : 0);
  const minCgpa = Number(app.min_cgpa !== undefined ? app.min_cgpa : 0);
  const isFlagEligible = app.is_eligible !== undefined ? Boolean(app.is_eligible) : true;
  if (!isFlagEligible || cgpa < minCgpa) {
    return { eligible: false, reason: `CGPA ${cgpa} < cutoff ${minCgpa} or marked ineligible` };
  }

  const branchesRaw = String(app.eligible_branches || 'All').trim();
  if (!branchesRaw || branchesRaw.toLowerCase() === 'all') {
    return { eligible: true, reason: 'All branches eligible and CGPA cutoff met' };
  }

  const allowed = branchesRaw.split(',').map(b => b.trim().toLowerCase()).filter(Boolean);
  const dept = String(app.student_dept || app.department || '').trim().toLowerCase();
  if (!allowed.includes(dept)) {
    return { eligible: false, reason: `Department '${app.student_dept || app.department}' not in [${branchesRaw}]` };
  }
  return { eligible: true, reason: 'Department and CGPA criteria satisfied' };
}

// Track completed items inside Thread 1/2/3/4 when queue messages arrive
const pendingQueue = [];
let upstreamDone = false;
let resolveQueueWaiter = null;

parentPort.on('message', (msg) => {
  if (!msg) return;
  if (msg.type === 'ENQUEUE' && msg.item) {
    pendingQueue.push(msg.item);
    if (resolveQueueWaiter) {
      const fn = resolveQueueWaiter;
      resolveQueueWaiter = null;
      fn();
    }
  } else if (msg.type === 'UPSTREAM_DONE') {
    upstreamDone = true;
    if (resolveQueueWaiter) {
      const fn = resolveQueueWaiter;
      resolveQueueWaiter = null;
      fn();
    }
  } else if (msg.type === 'SHUTDOWN') {
    Atomics.store(sharedView, 1, 1);
    if (resolveQueueWaiter) {
      const fn = resolveQueueWaiter;
      resolveQueueWaiter = null;
      fn();
    }
  }
});

function waitForQueueItem() {
  if (pendingQueue.length > 0 || upstreamDone || isShutdownRequested()) {
    return Promise.resolve();
  }
  sendStatus('Waiting');
  return new Promise(resolve => {
    let settled = false;
    let timer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
      if (resolveQueueWaiter === finish) {
        resolveQueueWaiter = null;
      }
      resolve();
    };
    resolveQueueWaiter = finish;
    timer = setInterval(() => {
      if (pendingQueue.length > 0 || upstreamDone || isShutdownRequested()) {
        finish();
      }
    }, 10);
  });
}

async function runApplicationProcessor() {
  sendStatus('Running');
  log(`Started on OS thread #${threadId}. Queue size: ${initialApplications.length}`);

  if (simulateError) {
    throw new Error('Simulated exception inside ApplicationProcessorThread');
  }

  const seenAppIds = new Set();
  let processedCount = 0;

  for (const app of initialApplications) {
    if (isShutdownRequested()) {
      log('Shutdown event received; halting application processing cleanly.', 'WARN');
      break;
    }

    acquireMutex();
    let isDuplicate = false;
    try {
      if (seenAppIds.has(app.id)) {
        isDuplicate = true;
      } else {
        seenAppIds.add(app.id);
      }
    } finally {
      releaseMutex();
    }

    if (isDuplicate) {
      log(`Duplicate application #${app.id} (${app.student_name || 'Candidate'}) skipped safely.`, 'WARN');
      continue;
    }

    const eligibility = checkEligibility(app);
    const processedItem = {
      ...app,
      eligible: eligibility.eligible,
      eligibilityReason: eligibility.reason,
      processingStatus: eligibility.eligible ? 'validated_for_approval' : 'ineligible'
    };

    processedCount += 1;
    log(`Processed Application #${app.id} (${app.student_name || app.usn}) -> ${processedItem.processingStatus}`);

    parentPort.postMessage({
      type: 'APPLICATION_PROCESSED',
      threadName,
      threadId,
      item: processedItem
    });
  }

  parentPort.postMessage({ type: 'STAGE_DONE', role, threadName, threadId, count: processedCount });
  sendStatus('Completed', { itemsProcessed: processedCount });
  log(`Completed. Total applications processed: ${processedCount}`);
}

async function runApprovalProcessor() {
  sendStatus('Waiting');
  log(`Started on OS thread #${threadId}. Waiting for validated applications.`);

  if (simulateError) {
    throw new Error('Simulated exception inside ApprovalProcessorThread');
  }

  const approvedIds = new Set();
  let processedCount = 0;

  while (!isShutdownRequested()) {
    await waitForQueueItem();
    if (isShutdownRequested()) break;

    if (pendingQueue.length === 0 && upstreamDone) {
      break;
    }

    while (pendingQueue.length > 0 && !isShutdownRequested()) {
      sendStatus('Running');
      const item = pendingQueue.shift();

      acquireMutex();
      let conflict = false;
      try {
        if (approvedIds.has(item.id)) {
          conflict = true;
        } else {
          approvedIds.add(item.id);
        }
      } finally {
        releaseMutex();
      }

      if (conflict) {
        log(`Conflicting approval update prevented for Application #${item.id}.`, 'WARN');
        continue;
      }

      let decisionStatus = item.status || 'applied';
      if (!item.eligible) {
        decisionStatus = 'rejected';
      } else if (decisionStatus === 'applied') {
        decisionStatus = 'shortlisted';
      }

      const approvalRecord = {
        ...item,
        decisionStatus,
        approvalOutcome: decisionStatus === 'rejected' ? 'Rejected' : 'Approved / Shortlisted'
      };

      processedCount += 1;
      log(`Approval decision for Application #${item.id} (${item.student_name || item.usn}): ${approvalRecord.approvalOutcome}`);

      parentPort.postMessage({
        type: 'APPROVAL_PROCESSED',
        threadName,
        threadId,
        item: approvalRecord
      });
    }
  }

  parentPort.postMessage({ type: 'STAGE_DONE', role, threadName, threadId, count: processedCount });
  sendStatus('Completed', { itemsProcessed: processedCount });
  log(`Completed. Total approvals processed: ${processedCount}`);
}

async function runNotificationProcessor() {
  sendStatus('Waiting');
  log(`Started on OS thread #${threadId}. Waiting for approval decisions.`);

  if (simulateError) {
    throw new Error('Simulated exception inside NotificationProcessorThread');
  }

  const notifiedKeys = new Set();
  let generatedCount = 0;

  while (!isShutdownRequested()) {
    await waitForQueueItem();
    if (isShutdownRequested()) break;

    if (pendingQueue.length === 0 && upstreamDone) {
      break;
    }

    while (pendingQueue.length > 0 && !isShutdownRequested()) {
      sendStatus('Running');
      const record = pendingQueue.shift();
      const key = `${record.id}:${record.decisionStatus}`;

      acquireMutex();
      let duplicateNotif = false;
      try {
        if (notifiedKeys.has(key)) {
          duplicateNotif = true;
        } else {
          notifiedKeys.add(key);
        }
      } finally {
        releaseMutex();
      }

      if (duplicateNotif) continue;

      const notification = {
        applicationId: record.id,
        userId: record.user_id || null,
        studentName: record.student_name || `Student #${record.student_id}`,
        usn: record.usn || '-',
        companyName: record.company_name || 'Company',
        title: `Application ${record.approvalOutcome}: ${record.drive_title || 'Placement Drive'}`,
        message: `${record.student_name || 'Candidate'} (${record.usn || '-'}) status for ${record.company_name || 'Drive'}: ${record.decisionStatus.toUpperCase()}.`
      };

      generatedCount += 1;
      log(`Generated notification for ${notification.studentName} (${notification.companyName}): ${record.decisionStatus}`);

      parentPort.postMessage({
        type: 'NOTIFICATION_GENERATED',
        threadName,
        threadId,
        notification
      });
    }
  }

  parentPort.postMessage({ type: 'STAGE_DONE', role, threadName, threadId, count: generatedCount });
  sendStatus('Completed', { itemsProcessed: generatedCount });
  log(`Completed. Total notifications generated: ${generatedCount}`);
}

async function runReportGenerator() {
  sendStatus('Running');
  log(`Started on OS thread #${threadId}. Generating placement statistics concurrently.`);

  if (simulateError) {
    throw new Error('Simulated exception inside ReportGeneratorThread');
  }

  // Wait for either approval updates or upstream completion while building stats under mutex
  const mergedMap = new Map();
  for (const baseApp of reportSnapshot) {
    mergedMap.set(baseApp.id, { ...baseApp });
  }

  while (!isShutdownRequested()) {
    await waitForQueueItem();
    while (pendingQueue.length > 0) {
      const updated = pendingQueue.shift();
      acquireMutex();
      try {
        mergedMap.set(updated.id, {
          ...(mergedMap.get(updated.id) || {}),
          ...updated,
          status: updated.decisionStatus || updated.status
        });
      } finally {
        releaseMutex();
      }
    }
    if (isShutdownRequested() || upstreamDone) {
      break;
    }
  }

  acquireMutex();
  let report;
  try {
    const records = Array.from(mergedMap.values());
    let approvedCount = 0;
    let pendingCount = 0;
    let rejectedCount = 0;
    const companyStatsMap = {};

    for (const r of records) {
      const st = String(r.status || 'applied').toLowerCase();
      const company = r.company_name || 'Unknown Company';
      if (!companyStatsMap[company]) {
        companyStatsMap[company] = { companyName: company, total: 0, approved: 0, pending: 0, rejected: 0 };
      }
      companyStatsMap[company].total += 1;

      if (st === 'selected' || st === 'shortlisted') {
        approvedCount += 1;
        companyStatsMap[company].approved += 1;
      } else if (st === 'rejected') {
        rejectedCount += 1;
        companyStatsMap[company].rejected += 1;
      } else {
        pendingCount += 1;
        companyStatsMap[company].pending += 1;
      }
    }

    report = {
      generatedAt: new Date().toISOString(),
      totalApplications: records.length,
      approvedCount,
      pendingCount,
      rejectedCount,
      companyWiseStats: Object.values(companyStatsMap)
    };
  } finally {
    releaseMutex();
  }

  parentPort.postMessage({
    type: 'REPORT_READY',
    threadName,
    threadId,
    report
  });
  parentPort.postMessage({ type: 'STAGE_DONE', role, threadName, threadId, count: 1 });
  sendStatus('Completed', { itemsProcessed: 1 });
  log(`Report generated: Approved=${report.approvedCount}, Pending=${report.pendingCount}, Rejected=${report.rejectedCount}`);
}

(async () => {
  try {
    if (role === 'APPLICATION') await runApplicationProcessor();
    else if (role === 'APPROVAL') await runApprovalProcessor();
    else if (role === 'NOTIFICATION') await runNotificationProcessor();
    else if (role === 'REPORT') await runReportGenerator();
    else throw new Error(`Unknown worker role: ${role}`);
  } catch (err) {
    log(`Thread error: ${err.message}`, 'ERROR');
    sendStatus('Error', { error: err.message });
    parentPort.postMessage({
      type: 'THREAD_ERROR',
      threadName,
      threadId,
      role,
      error: err.message
    });
    process.exitCode = 1;
  } finally {
    parentPort.close();
  }
})();
