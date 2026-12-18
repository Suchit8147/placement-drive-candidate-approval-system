const express = require('express');
const router = express.Router();
const { runFCFS } = require('../../engines/engine-1-ospp/fcfs/fcfsScheduler');
const { runPriorityScheduling } = require('../../engines/engine-1-ospp/priority-scheduling/priorityScheduler');
const { simulateCandidateApprovalSync } = require('../../engines/engine-1-ospp/semaphore/semaphoreMutex');
const { runBankersAlgorithm } = require('../../engines/engine-1-ospp/bankers-algorithm/bankersAlgorithm');
const { defaultSimulation, runSemaphoreTestSuite } = require('../../engines/engine-1-ospp/semaphore/semaphoreInteractive');
const { runSemaphoreTimelineSimulation } = require('../../engines/engine-1-ospp/semaphore/semaphoreTimeline');
const { defaultReaderWriterSimulation, sharedDataRWLock, runReaderWriterTimelineSimulation, runReaderWriterTestSuite } = require('../../engines/engine-1-ospp/reader-writer/readerWriterSync');
const { defaultMultithreadingManager, runMultithreadingTestSuite } = require('../../engines/engine-1-ospp/multithreading/multithreadingManager');
const { candidateStatusMutex, simulateConcurrentStatusUpdates } = require('../../engines/engine-1-ospp/critical-section/criticalSectionMutex');
const db = require('../config/db');

// Implementation 1: FCFS Scheduling Endpoint
router.post('/fcfs', (req, res) => {
  try {
    const { processes } = req.body;
    if (!processes || !Array.isArray(processes) || processes.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid input: Expected non-empty array of processes [{ id, arrivalTime, burstTime }]'
      });
    }

    const output = runFCFS(processes);
    res.json({ success: true, data: output });
  } catch (err) {
    res.status(500).json({ success: false, message: 'FCFS Scheduling Error: ' + err.message });
  }
});

// Implementation 2: Priority Scheduling Endpoint
router.post('/priority', (req, res) => {
  try {
    const { processes, lowerNumberHigherPriority } = req.body;
    if (!processes || !Array.isArray(processes) || processes.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid input: Expected non-empty array of processes [{ id, arrivalTime, burstTime, priority }]'
      });
    }

    const output = runPriorityScheduling(processes, { lowerNumberHigherPriority });
    res.json({ success: true, data: output });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Priority Scheduling Error: ' + err.message });
  }
});

// Implementation 3: Semaphore Mutex Synchronization Endpoint
router.post('/semaphore', (req, res) => {
  try {
    const { candidateId, resourceKey, approvers } = req.body;
    if (!approvers || !Array.isArray(approvers) || approvers.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid input: Expected non-empty array of approvers [{ id, role, targetStatus }]'
      });
    }

    const output = simulateCandidateApprovalSync({ candidateId, resourceKey, approvers });
    res.json({ success: true, data: output });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Semaphore Mutex Error: ' + err.message });
  }
});

// Implementation 4: Banker's Deadlock Avoidance Endpoint
router.post('/bankers', (req, res) => {
  try {
    const { available, processes, resourceNames, request } = req.body;
    if (!available || !Array.isArray(available) || !processes || !Array.isArray(processes) || processes.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid input: Expected available[] and non-empty processes[{ id, allocation, max }]'
      });
    }

    const output = runBankersAlgorithm({ available, processes, resourceNames, request });
    res.json({ success: true, data: output });
  } catch (err) {
    res.status(500).json({ success: false, message: "Banker's Algorithm Error: " + err.message });
  }
});


// Implementation 3: Semaphore / Mutual Exclusion Endpoints
// Full dynamic timeline simulation (User input driven)
router.post('/semaphore/timeline', (req, res) => {
  try {
    const result = runSemaphoreTimelineSimulation(req.body);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

// GET current state (interactive simulation)
router.get('/semaphore', (req, res) => {
  try {
    res.json({ success: true, data: defaultSimulation.getState() });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Semaphore State Error: ' + err.message });
  }
});

// POST wait (request resource)
router.post('/semaphore/wait', (req, res) => {
  try {
    const { processId } = req.body;
    if (!processId) {
      return res.status(400).json({
        success: false,
        message: 'Missing processId. Expected administrator identifier (e.g. "Admin A").'
      });
    }
    const result = defaultSimulation.wait(processId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Semaphore wait error: ' + err.message });
  }
});

// POST signal (release resource)
router.post('/semaphore/signal', (req, res) => {
  try {
    const { processId } = req.body;
    const result = defaultSimulation.signal(processId || null);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Semaphore signal error: ' + err.message });
  }
});

// POST reset simulation
router.post('/semaphore/reset', (req, res) => {
  try {
    const result = defaultSimulation.reset();
    res.json({ success: true, message: 'Simulation reset successfully', state: result });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Semaphore reset error: ' + err.message });
  }
});

// GET automated test suite run
router.get('/semaphore/test-suite', (req, res) => {
  try {
    const suiteResult = runSemaphoreTestSuite();
    res.json({ success: true, data: suiteResult });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Semaphore test suite error: ' + err.message });
  }
});

// Implementation 4: Reader-Writer Synchronization Endpoints
router.get('/reader-writer', (req, res) => {
  try {
    res.json({ success: true, data: defaultReaderWriterSimulation.getState() });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reader-Writer state error: ' + err.message });
  }
});

router.post('/reader-writer/read/start', (req, res) => {
  try {
    const { readerId } = req.body || {};
    const result = defaultReaderWriterSimulation.startRead(readerId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reader start error: ' + err.message });
  }
});

router.post('/reader-writer/read/end', (req, res) => {
  try {
    const { readerId } = req.body || {};
    const result = defaultReaderWriterSimulation.endRead(readerId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reader end error: ' + err.message });
  }
});

router.post('/reader-writer/write/start', (req, res) => {
  try {
    const { writerId } = req.body || {};
    const result = defaultReaderWriterSimulation.startWrite(writerId || 'Placement Coordinator');
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Writer start error: ' + err.message });
  }
});

router.post('/reader-writer/write/end', (req, res) => {
  try {
    const { writerId } = req.body || {};
    const result = defaultReaderWriterSimulation.endWrite(writerId);
    res.json(result);
  } catch (err) {
    res.status(500).json({ success: false, message: 'Writer end error: ' + err.message });
  }
});

router.post('/reader-writer/reset', (req, res) => {
  try {
    const state = defaultReaderWriterSimulation.reset();
    res.json({ success: true, message: 'Reader-Writer simulation reset.', state });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reader-Writer reset error: ' + err.message });
  }
});

router.post('/reader-writer/simulate', (req, res) => {
  try {
    const events = req.body && req.body.events ? req.body.events : [];
    const result = runReaderWriterTimelineSimulation(events);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
});

router.get('/reader-writer/test-suite', (req, res) => {
  try {
    const suiteResult = runReaderWriterTestSuite();
    res.json({ success: true, data: suiteResult });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reader-Writer test suite error: ' + err.message });
  }
});

// Protected concurrent snapshot read from existing database under ReaderWriterLock
router.get('/reader-writer/snapshot', async (req, res) => {
  try {
    const snapshot = await sharedDataRWLock.withReadLock(async () => {
      if (db.isMySQLConnected()) {
        const [students, applications, schedules, results] = await Promise.all([
          db.query('SELECT id, usn, name, department, cgpa, is_eligible FROM Students ORDER BY id ASC'),
          db.query('SELECT id, drive_id, student_id, status, current_round_id FROM Applications ORDER BY id ASC'),
          db.query('SELECT id, application_id, room_id, interviewer_id, start_time, end_time, status FROM InterviewSchedules ORDER BY id ASC'),
          db.query('SELECT id, application_id, total_score, decision FROM Results ORDER BY id ASC')
        ]);
        return { students, applications, schedules, results };
      }

      const inMem = db.getInMemStore();
      return {
        students: inMem.Students,
        applications: inMem.Applications,
        schedules: inMem.InterviewSchedules,
        results: inMem.Results
      };
    });

    res.json({
      success: true,
      lockMode: 'Shared Read Lock (ReaderWriterLock)',
      counts: {
        students: (snapshot.students || []).length,
        applications: (snapshot.applications || []).length,
        schedules: (snapshot.schedules || []).length,
        results: (snapshot.results || []).length
      },
      snapshot
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Reader-Writer snapshot error: ' + err.message });
  }
});

// Implementation 5: Multithreading (4 Concurrent Background Worker Threads)
async function loadApplicationsForWorkers() {
  if (db.isMySQLConnected()) {
    const sql = `
      SELECT a.id, a.drive_id, a.student_id, a.status, a.current_round_id,
             s.user_id, s.name AS student_name, s.usn, s.department AS student_dept, s.cgpa, s.is_eligible,
             pd.title AS drive_title, pd.min_cgpa, pd.eligible_branches,
             c.company_name
      FROM Applications a
      JOIN Students s ON a.student_id = s.id
      JOIN PlacementDrives pd ON a.drive_id = pd.id
      JOIN Companies c ON pd.company_id = c.id
      ORDER BY a.id ASC
    `;
    const rows = await db.query(sql);
    return Array.isArray(rows) ? rows : [];
  }

  const inMem = db.getInMemStore();
  return inMem.Applications.map(a => {
    const student = inMem.Students.find(s => s.id === a.student_id) || {};
    const drive = inMem.PlacementDrives.find(d => d.id === a.drive_id) || {};
    const company = inMem.Companies.find(c => c.id === drive.company_id) || {};
    return {
      ...a,
      user_id: student.user_id,
      student_name: student.name,
      usn: student.usn,
      student_dept: student.department,
      cgpa: student.cgpa,
      is_eligible: student.is_eligible,
      drive_title: drive.title,
      min_cgpa: drive.min_cgpa,
      eligible_branches: drive.eligible_branches,
      company_name: company.company_name
    };
  });
}

router.get('/multithreading/status', (req, res) => {
  try {
    res.json({ success: true, data: defaultMultithreadingManager.getStatus() });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Multithreading status error: ' + err.message });
  }
});

router.post('/multithreading/start', async (req, res) => {
  try {
    const body = req.body || {};
    const applications = Array.isArray(body.applications)
      ? body.applications
      : await loadApplicationsForWorkers();

    const result = await defaultMultithreadingManager.start(applications, {
      waitForCompletion: Boolean(body.waitForCompletion),
      simulateErrorRole: body.simulateErrorRole || null
    });
    res.json({ success: result.success, message: result.message, data: result.status });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Multithreading start error: ' + err.message });
  }
});

router.post('/multithreading/stop', async (req, res) => {
  try {
    const result = await defaultMultithreadingManager.stop();
    res.json({ success: result.success, message: result.message, data: result.status });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Multithreading stop error: ' + err.message });
  }
});

router.post('/multithreading/reset', (req, res) => {
  try {
    const status = defaultMultithreadingManager.reset();
    res.json({ success: true, message: 'Multithreading engine reset.', data: status });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Multithreading reset error: ' + err.message });
  }
});

router.get('/multithreading/test-suite', async (req, res) => {
  try {
    const suite = await runMultithreadingTestSuite();
    res.json({ success: true, data: suite });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Multithreading test suite error: ' + err.message });
  }
});

// Implementation 6: Critical Section Mutex (Candidate Status Updates)
router.get('/critical-section/logs', (req, res) => {
  try {
    res.json({
      success: true,
      activeLocks: candidateStatusMutex.getActiveLocks(),
      logs: candidateStatusMutex.getLogs()
    });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Critical Section logs error: ' + err.message });
  }
});

router.post('/critical-section/simulate', async (req, res) => {
  try {
    const { candidate, updates } = req.body || {};
    const result = await simulateConcurrentStatusUpdates(candidate, updates);
    res.json({ success: true, data: result });
  } catch (err) {
    res.status(500).json({ success: false, message: 'Critical Section simulation error: ' + err.message });
  }
});


module.exports = router;
