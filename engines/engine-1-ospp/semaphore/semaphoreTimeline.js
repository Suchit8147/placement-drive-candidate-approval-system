/**
 * OSPP Engine - Implementation 1 (Enhanced): Semaphore / Mutex Synchronization
 * * Title: Interview Room Booking Synchronization
 * Purpose: Demonstrates how Semaphore/Mutex prevents multiple administrators from
 * modifying the same shared interview-room booking resource simultaneously.
 * * Placement Scenario:
 * Administrators (e.g. Admin A, Admin B, HR Team) request actions (BOOK ROOM, UPDATE BOOKING, VIEW BOOKING)
 * on a shared interview room. A binary semaphore (Mutex) guarantees mutual exclusion in the critical section.
 */

function runSemaphoreTimelineSimulation(input) {
  const {
    resourceName = 'Interview Room 1',
    initialSemaphore = 1,
    processes = [],
    executionOrderType = 'arrival' // 'arrival' or 'custom'
  } = input || {};

  // Validation
  if (!processes || !Array.isArray(processes) || processes.length === 0) {
    throw new Error('Invalid input: At least one process must be provided.');
  }

  const semInit = parseInt(initialSemaphore, 10);
  if (isNaN(semInit) || semInit < 1) {
    throw new Error('Invalid Initial Semaphore: Value must be a positive integer (e.g., 1 for Mutex).');
  }

  const cleanProcesses = processes.map((p, idx) => {
    const id = (p.id || `P${idx + 1}`).trim();
    const name = (p.name || `Admin ${idx + 1}`).trim();
    const arrivalTime = Math.max(0, parseInt(p.arrivalTime, 10) || 0);
    const executionTime = parseInt(p.executionTime, 10);
    const action = (p.action || 'BOOK ROOM').trim().toUpperCase();

    if (isNaN(executionTime) || executionTime <= 0) {
      throw new Error(`Process ${id} (${name}) has invalid execution time: must be positive integer (> 0).`);
    }

    return {
      id,
      name,
      arrivalTime,
      executionTime,
      action
    };
  });

  // Check duplicate Process IDs
  const idSet = new Set();
  for (const p of cleanProcesses) {
    if (idSet.has(p.id)) {
      throw new Error(`Duplicate Process ID detected: "${p.id}". Each process must have a unique identifier.`);
    }
    idSet.add(p.id);
  }

  // Determine process queue order
  let orderedProcesses;
  if (executionOrderType === 'custom') {
    orderedProcesses = [...cleanProcesses];
  } else {
    // Default arrival-time order (stable sort with tie breaker on ID)
    orderedProcesses = [...cleanProcesses].sort((a, b) => {
      if (a.arrivalTime !== b.arrivalTime) return a.arrivalTime - b.arrivalTime;
      return a.id.localeCompare(b.id);
    });
  }

  // Simulation State
  let currentSemaphore = semInit;
  let currentOwner = null;
  let runningProcess = null;
  let remainingRunTime = 0;
  const waitingQueue = []; // FIFO array of process objects

  // To track pending arrivals
  const pendingArrivals = [...orderedProcesses].sort((a, b) => a.arrivalTime - b.arrivalTime);

  // Results
  const timeline = [];
  const executionLog = [];
  const processMetrics = {};

  cleanProcesses.forEach(p => {
    processMetrics[p.id] = {
      id: p.id,
      name: p.name,
      action: p.action,
      arrivalTime: p.arrivalTime,
      executionTime: p.executionTime,
      startTime: null,
      completionTime: null,
      waitingTime: 0,
      turnaroundTime: 0,
      status: 'READY'
    };
  });

  let currentTime = 0;
  const maxSimulationTime = 500; // Guard against infinite loop

  function logTimeline(time, processId, action, semVal, owner, status, extraMsg = '') {
    const proc = cleanProcesses.find(p => p.id === processId);
    timeline.push({
      time,
      processId,
      processName: proc ? proc.name : (processId || 'System'),
      action,
      semaphoreValue: semVal,
      resourceOwner: owner ? owner.name : 'None',
      resourceOwnerId: owner ? owner.id : null,
      status,
      waitingQueue: waitingQueue.map(p => `${p.id} (${p.name})`),
      message: extraMsg
    });
  }

  function addLog(step, action, processId, semBefore, semAfter, owner, details) {
    executionLog.push({
      step,
      time: currentTime,
      action,
      processId,
      semaphoreBefore: semBefore,
      semaphoreAfter: semAfter,
      resourceOwner: owner ? `${owner.id} (${owner.name})` : 'None',
      waitingQueue: waitingQueue.map(p => p.id),
      details
    });
  }

  let stepCounter = 1;

  addLog(stepCounter++, 'INITIALIZATION', 'SYSTEM', currentSemaphore, currentSemaphore, null,
    `Simulation initialized for '${resourceName}'. Initial Semaphore = ${currentSemaphore}. Shared resource is AVAILABLE.`
  );

  // Run simulation until all processes have arrived and completed
  while ((pendingArrivals.length > 0 || waitingQueue.length > 0 || runningProcess !== null) && currentTime <= maxSimulationTime) {
    // 1. Check for completions at currentTime
    if (runningProcess !== null && remainingRunTime === 0) {
      const completedProc = runningProcess;
      const semBefore = currentSemaphore;

      processMetrics[completedProc.id].completionTime = currentTime;
      processMetrics[completedProc.id].turnaroundTime = currentTime - processMetrics[completedProc.id].arrivalTime;
      processMetrics[completedProc.id].waitingTime = processMetrics[completedProc.id].turnaroundTime - completedProc.executionTime;
      processMetrics[completedProc.id].status = 'COMPLETED';

      // Signal / V operation
      if (waitingQueue.length > 0) {
        // Handover to next waiting process
        const nextProc = waitingQueue.shift();
        runningProcess = nextProc;
        remainingRunTime = nextProc.executionTime;
        currentOwner = nextProc;
        // Semaphore remains 0 since ownership directly transfers
        currentSemaphore = 0;

        processMetrics[nextProc.id].startTime = currentTime;
        processMetrics[nextProc.id].status = 'RUNNING';

        addLog(stepCounter++, 'SIGNAL & HANDOVER', completedProc.id, semBefore, currentSemaphore, currentOwner,
          `Process ${completedProc.id} (${completedProc.action}) finished execution and executed signal(). Lock transferred to waiting process ${nextProc.id} (${nextProc.name}). Semaphore remains 0.`
        );

        logTimeline(currentTime, completedProc.id, completedProc.action, 0, completedProc, 'LOCK RELEASED',
          `${completedProc.name} completed ${completedProc.action} and released lock.`
        );

        logTimeline(currentTime, nextProc.id, nextProc.action, currentSemaphore, currentOwner, 'LOCK ACQUIRED',
          `${nextProc.name} dequeued from waiting queue and entered Critical Section.`
        );
      } else {
        // No waiting processes -> release lock, S becomes 1
        currentSemaphore = 1;
        currentOwner = null;
        runningProcess = null;

        addLog(stepCounter++, 'SIGNAL_RELEASE', completedProc.id, semBefore, currentSemaphore, null,
          `Process ${completedProc.id} finished execution and executed signal(). Waiting queue is empty. Semaphore restored to 1. Resource is AVAILABLE.`
        );

        logTimeline(currentTime, completedProc.id, completedProc.action, currentSemaphore, null, 'LOCK RELEASED',
          `${completedProc.name} finished. Waiting queue empty. ${resourceName} is now AVAILABLE.`
        );
      }
    }

    // 2. Process all arrivals at currentTime
    const arrivalsAtCurrentTime = [];
    while (pendingArrivals.length > 0 && pendingArrivals[0].arrivalTime === currentTime) {
      arrivalsAtCurrentTime.push(pendingArrivals.shift());
    }

    for (const arrivingProc of arrivalsAtCurrentTime) {
      const semBefore = currentSemaphore;

      // wait() / P operation
      if (currentSemaphore > 0 && runningProcess === null) {
        // Resource is available!
        currentSemaphore -= 1;
        runningProcess = arrivingProc;
        currentOwner = arrivingProc;
        remainingRunTime = arrivingProc.executionTime;

        processMetrics[arrivingProc.id].startTime = currentTime;
        processMetrics[arrivingProc.id].status = 'RUNNING';

        addLog(stepCounter++, 'WAIT_ACQUIRE', arrivingProc.id, semBefore, currentSemaphore, currentOwner,
          `Process ${arrivingProc.id} (${arrivingProc.name}) executed wait(). Semaphore was 1 -> decremented to 0. Acquired lock on '${resourceName}' for ${arrivingProc.action}.`
        );

        logTimeline(currentTime, arrivingProc.id, arrivingProc.action, currentSemaphore, currentOwner, 'LOCK ACQUIRED',
          `${arrivingProc.name} arrived, acquired lock, and entered Critical Section.`
        );
      } else {
        // Resource is locked! Enqueue into FIFO waiting queue
        waitingQueue.push(arrivingProc);
        processMetrics[arrivingProc.id].status = 'WAITING';

        addLog(stepCounter++, 'WAIT_BLOCKED', arrivingProc.id, semBefore, currentSemaphore, currentOwner,
          `Process ${arrivingProc.id} (${arrivingProc.name}) executed wait() for ${arrivingProc.action}. Resource is LOCKED by ${currentOwner ? currentOwner.name : 'Unknown'}. Process added to FIFO waiting queue.`
        );

        logTimeline(currentTime, arrivingProc.id, arrivingProc.action, currentSemaphore, currentOwner, 'WAITING',
          `${arrivingProc.name} arrived but ${resourceName} is LOCKED. Placed into Waiting Queue.`
        );
      }
    }

    // 3. Advance time to next critical event
    // Find next arrival time or completion time
    let nextTime;
    if (runningProcess !== null) {
      const completionTime = currentTime + remainingRunTime;
      const nextArrivalTime = pendingArrivals.length > 0 ? pendingArrivals[0].arrivalTime : Infinity;
      nextTime = Math.min(completionTime, nextArrivalTime);
    } else if (pendingArrivals.length > 0) {
      nextTime = pendingArrivals[0].arrivalTime;
    } else {
      break;
    }

    const timeDelta = nextTime - currentTime;
    if (timeDelta <= 0 && pendingArrivals.length > 0 && pendingArrivals[0].arrivalTime === currentTime) {
      // Multiple arrivals at same time handled in loop above
    } else if (timeDelta > 0) {
      if (runningProcess !== null) {
        remainingRunTime -= timeDelta;
      }
      currentTime = nextTime;
    } else {
      currentTime++;
    }
  }

  // Summary statistics
  const summaryList = Object.values(processMetrics);
  const totalTurnaround = summaryList.reduce((acc, p) => acc + p.turnaroundTime, 0);
  const totalWaiting = summaryList.reduce((acc, p) => acc + p.waitingTime, 0);

  return {
    resourceName,
    initialSemaphore: semInit,
    finalSemaphore: currentSemaphore,
    finalResourceStatus: currentSemaphore === 1 ? 'AVAILABLE' : 'LOCKED',
    currentResourceOwner: currentOwner ? currentOwner.name : 'None',
    waitingQueue: waitingQueue.map(p => p.id),
    totalProcesses: cleanProcesses.length,
    timeline,
    executionLog,
    processSummary: summaryList,
    metrics: {
      totalTime: currentTime,
      averageWaitingTime: Number((totalWaiting / summaryList.length).toFixed(2)),
      averageTurnaroundTime: Number((totalTurnaround / summaryList.length).toFixed(2))
    }
  };
}

module.exports = {
  runSemaphoreTimelineSimulation
};
