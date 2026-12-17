const express = require('express');
const router = express.Router();
const { runFCFS } = require('../../engines/engine-1-ospp/fcfs/fcfsScheduler');
const { runPriorityScheduling } = require('../../engines/engine-1-ospp/priority-scheduling/priorityScheduler');
const { simulateCandidateApprovalSync } = require('../../engines/engine-1-ospp/semaphore/semaphoreMutex');
const { runBankersAlgorithm } = require('../../engines/engine-1-ospp/bankers-algorithm/bankersAlgorithm');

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

module.exports = router;
