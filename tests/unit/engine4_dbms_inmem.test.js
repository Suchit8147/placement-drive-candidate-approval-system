const assert = require('node:assert/strict');
const db = require('../../backend/config/db');
const { simulateConcurrentTransaction, executeStatusProcedure } = require('../../backend/controllers/dbmsController');

function invokeController(fn, body = {}) {
  return new Promise((resolve) => {
    let statusCode = 200;
    const req = { body };
    const res = {
      status(code) { statusCode = code; return this; },
      json(payload) { resolve({ statusCode, payload }); }
    };
    Promise.resolve(fn(req, res)).catch(err => resolve({ statusCode: 500, error: err }));
  });
}

async function runTests() {
  const results = [];
  const inMem = db.getInMemStore();

  async function test(id, scenario, fn) {
    // Snapshot mutable in-memory tables so every test is isolated
    const snapSchedules = JSON.parse(JSON.stringify(inMem.InterviewSchedules));
    const snapApps = JSON.parse(JSON.stringify(inMem.Applications));
    const snapNotifs = JSON.parse(JSON.stringify(inMem.Notifications));
    try {
      const detail = await fn();
      results.push({ id, engine: 'Engine 4 (DBMS - InMem Sim)', scenario, status: 'PASS', detail: detail || 'Verified' });
    } catch (err) {
      results.push({ id, engine: 'Engine 4 (DBMS - InMem Sim)', scenario, status: 'FAIL', detail: err.message });
    } finally {
      inMem.InterviewSchedules.splice(0, inMem.InterviewSchedules.length, ...snapSchedules);
      inMem.Applications.splice(0, inMem.Applications.length, ...snapApps);
      inMem.Notifications.splice(0, inMem.Notifications.length, ...snapNotifs);
    }
  }

  // --- 4.1 Transactions and Rollback (In-Memory Simulation) ---
  await test('DBMS-SIM-TX-01', 'Concurrent TX1 commits and overlapping TX2 rolls back preserving consistency', async () => {
    const initialCount = inMem.InterviewSchedules.length;
    const res = await invokeController(simulateConcurrentTransaction, {
      roomId: 1,
      slot1: { start: '2026-11-20 14:00:00', end: '2026-11-20 15:00:00' },
      slot2: { start: '2026-11-20 14:30:00', end: '2026-11-20 15:30:00' }
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.summary.transaction1.status, 'COMMITTED');
    assert.equal(res.payload.summary.transaction2.status, 'ROLLED_BACK');
    assert.equal(inMem.InterviewSchedules.length, initialCount + 1);
    return 'TX1 COMMITTED, TX2 ROLLED_BACK, exactly 1 row added';
  });

  await test('DBMS-SIM-TX-02', 'TX1 rolls back if slot1 conflicts with existing schedule', async () => {
    const initialCount = inMem.InterviewSchedules.length;
    const res = await invokeController(simulateConcurrentTransaction, {
      roomId: 1,
      slot1: { start: '2026-11-20 10:15:00', end: '2026-11-20 10:45:00' }, // overlaps seed S1 (10:00-11:00)
      slot2: { start: '2026-11-20 16:00:00', end: '2026-11-20 17:00:00' }
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.payload.summary.transaction1.status, 'ROLLED_BACK');
    assert.equal(res.payload.summary.transaction2.status, 'COMMITTED');
    assert.equal(inMem.InterviewSchedules.length, initialCount);
    return 'TX1 rolled back on existing conflict; data consistent';
  });

  await test('DBMS-SIM-TX-03', 'Invalid transaction timestamp triggers 500 error without corrupting store', async () => {
    const initialCount = inMem.InterviewSchedules.length;
    const res = await invokeController(simulateConcurrentTransaction, {
      roomId: 1,
      slot1: { start: 'invalid-date', end: '2026-11-20 15:00:00' }
    });
    assert.equal(res.statusCode, 500);
    assert.equal(inMem.InterviewSchedules.length, initialCount);
    return 'Invalid timestamp handled cleanly with zero store mutation';
  });

  // --- 4.2 Stored Procedure & Trigger (In-Memory Fallback) ---
  await test('DBMS-SIM-SP-01', 'Invalid or missing procedure inputs rejected with 400', async () => {
    const r1 = await invokeController(executeStatusProcedure, {});
    const r2 = await invokeController(executeStatusProcedure, { applicationId: 1, newStatus: 'invalid_state' });
    assert.equal(r1.statusCode, 400);
    assert.equal(r2.statusCode, 400);
    return 'Missing params and invalid status enum rejected (400)';
  });

  await test('DBMS-SIM-SP-02', 'Non-existent applicationId returns 404 without creating notification', async () => {
    const beforeNotifs = inMem.Notifications.length;
    const r = await invokeController(executeStatusProcedure, { applicationId: 99999, newStatus: 'selected' });
    assert.equal(r.statusCode, 404);
    assert.equal(inMem.Notifications.length, beforeNotifs);
    return 'Missing record returned 404; no notification inserted';
  });

  await test('DBMS-SIM-SP-03', 'Valid procedure execution updates application and fires simulated trigger', async () => {
    const beforeNotifs = inMem.Notifications.length;
    const r = await invokeController(executeStatusProcedure, { applicationId: 2, newStatus: 'shortlisted', remarks: 'Unit test' });
    assert.equal(r.statusCode, 200);
    assert.equal(r.payload.updatedApplication.status, 'shortlisted');
    assert.equal(r.payload.triggerGeneratedNotification.triggeredBy, 'trg_application_status_notification');
    assert.equal(inMem.Notifications.length, beforeNotifs + 1);
    return 'Application #2 updated and notification generated';
  });

  return results;
}

if (require.main === module) {
  runTests().then((res) => {
    const failed = res.filter(r => r.status === 'FAIL');
    console.log(`Engine 4 (DBMS In-Memory Sim): ${res.length - failed.length}/${res.length} Passed`);
    if (failed.length) {
      console.error(failed);
      process.exit(1);
    }
  });
}

module.exports = { runTests };
