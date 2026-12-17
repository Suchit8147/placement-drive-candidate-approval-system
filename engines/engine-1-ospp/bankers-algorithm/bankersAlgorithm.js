/**
 * OSPP Engine - Implementation 4: Banker's Deadlock Avoidance Algorithm
 * Purpose: Evaluates whether resource allocations for placement drives (Rooms, Interviewers, Labs)
 *          leave the system in a SAFE state, preventing circular-wait deadlocks.
 * Includes:
 *   1. Safety Algorithm (Need = Max - Allocation; iteratively find Finish[i]==false & Need[i]<=Work)
 *   2. Resource-Request Algorithm (validates Request <= Need & Request <= Available, tests safety)
 */

function isLessOrEqual(vecA, vecB) {
  for (let j = 0; j < vecA.length; j++) {
    if (vecA[j] > vecB[j]) return false;
  }
  return true;
}

function addVectors(vecA, vecB) {
  return vecA.map((val, j) => val + vecB[j]);
}

function subVectors(vecA, vecB) {
  return vecA.map((val, j) => val - vecB[j]);
}

function runSafetyCheck(available, processes, resourceNames = []) {
  const numResources = available.length;
  const n = processes.length;

  const needMatrix = processes.map(p => {
    const need = subVectors(p.max, p.allocation);
    if (need.some(v => v < 0)) {
      throw new Error(`Invalid state for [${p.id}]: Allocation exceeds Max claim.`);
    }
    return need;
  });

  let work = [...available];
  const finish = new Array(n).fill(false);
  const safeSequence = [];
  const stepLog = [];
  let stepNum = 1;

  let progress = true;
  while (safeSequence.length < n && progress) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (!finish[i] && isLessOrEqual(needMatrix[i], work)) {
        const workBefore = [...work];
        work = addVectors(work, processes[i].allocation);
        finish[i] = true;
        safeSequence.push(processes[i].id);
        progress = true;

        stepLog.push({
          step: stepNum++,
          processId: processes[i].id,
          need: needMatrix[i],
          workBefore,
          allocationReleased: processes[i].allocation,
          workAfter: [...work],
          note: `[${processes[i].id}] Need [${needMatrix[i].join(', ')}] <= Work [${workBefore.join(', ')}]. Executed & released Allocation [${processes[i].allocation.join(', ')}].`
        });
      }
    }
  }

  const isSafe = safeSequence.length === n;
  const unfinished = processes.filter((_, idx) => !finish[idx]).map(p => p.id);

  if (!isSafe) {
    stepLog.push({
      step: stepNum,
      processId: null,
      note: `UNSAFE STATE DETECTED: No remaining process can satisfy Need <= Work [${work.join(', ')}]. Blocked processes: [${unfinished.join(', ')}].`
    });
  }

  return {
    isSafe,
    safeSequence,
    unfinishedProcesses: unfinished,
    finalWorkVector: work,
    needMatrix: processes.map((p, idx) => ({
      id: p.id,
      allocation: p.allocation,
      max: p.max,
      need: needMatrix[idx]
    })),
    resourceNames: resourceNames.length === numResources
      ? resourceNames
      : available.map((_, idx) => `R${idx + 1}`),
    stepLog
  };
}

/**
 * Evaluates system safety and optional dynamic resource request using Banker's Algorithm.
 */
function runBankersAlgorithm({
  available = [],
  processes = [],
  resourceNames = ['Interview Rooms', 'Panelists', 'Computer Labs'],
  request = null
} = {}) {
  if (!Array.isArray(available) || available.length === 0) {
    throw new Error('Available resource vector must be a non-empty array.');
  }
  if (!Array.isArray(processes) || processes.length === 0) {
    throw new Error('Processes matrix must be a non-empty array.');
  }

  const numRes = available.length;
  const sanitizedAvailable = available.map(v => Math.max(0, parseInt(v, 10) || 0));
  const sanitizedProcs = processes.map((p, idx) => {
    const id = String(p.id || `Drive-${idx + 1}`);
    const alloc = (p.allocation || []).map(v => Math.max(0, parseInt(v, 10) || 0));
    const max = (p.max || []).map(v => Math.max(0, parseInt(v, 10) || 0));
    if (alloc.length !== numRes || max.length !== numRes) {
      throw new Error(`Process [${id}] vectors must match Available length (${numRes}).`);
    }
    return { id, allocation: alloc, max };
  });

  const baseSafety = runSafetyCheck(sanitizedAvailable, sanitizedProcs, resourceNames);

  let requestEvaluation = null;
  if (request && request.processId && Array.isArray(request.resources)) {
    const reqVec = request.resources.map(v => Math.max(0, parseInt(v, 10) || 0));
    if (reqVec.length !== numRes) {
      throw new Error(`Request vector length must match Available length (${numRes}).`);
    }

    const targetIdx = sanitizedProcs.findIndex(p => p.id === String(request.processId));
    if (targetIdx === -1) {
      throw new Error(`Requested process '${request.processId}' not found.`);
    }

    const targetNeed = subVectors(sanitizedProcs[targetIdx].max, sanitizedProcs[targetIdx].allocation);

    if (!isLessOrEqual(reqVec, targetNeed)) {
      requestEvaluation = {
        processId: request.processId,
        requested: reqVec,
        granted: false,
        reason: `Exceeded Maximum Claim: Request [${reqVec.join(', ')}] > Need [${targetNeed.join(', ')}].`
      };
    } else if (!isLessOrEqual(reqVec, sanitizedAvailable)) {
      requestEvaluation = {
        processId: request.processId,
        requested: reqVec,
        granted: false,
        reason: `Insufficient Available Resources: Request [${reqVec.join(', ')}] > Available [${sanitizedAvailable.join(', ')}]. Process must wait.`
      };
    } else {
      // Tentative allocation
      const trialAvailable = subVectors(sanitizedAvailable, reqVec);
      const trialProcs = sanitizedProcs.map((p, idx) =>
        idx === targetIdx
          ? { ...p, allocation: addVectors(p.allocation, reqVec) }
          : { ...p, allocation: [...p.allocation], max: [...p.max] }
      );

      const trialSafety = runSafetyCheck(trialAvailable, trialProcs, resourceNames);
      requestEvaluation = {
        processId: request.processId,
        requested: reqVec,
        granted: trialSafety.isSafe,
        resultingSafeSequence: trialSafety.safeSequence,
        reason: trialSafety.isSafe
          ? `GRANTED: Tentative allocation leaves system in SAFE state (${trialSafety.safeSequence.join(' -> ')}).`
          : `DENIED & ROLLED BACK: Granting request would put system into an UNSAFE state (potential deadlock).`,
        trialStepLog: trialSafety.stepLog
      };
    }
  }

  return {
    algorithm: "Banker's Deadlock Avoidance Algorithm",
    available: sanitizedAvailable,
    ...baseSafety,
    requestEvaluation
  };
}

module.exports = {
  runBankersAlgorithm
};
