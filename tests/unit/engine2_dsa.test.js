const assert = require('node:assert/strict');
const { checkIntervalConflict } = require('../../engines/engine-2-dsa/interval-overlap/intervalDetection');
const { allocateRoomsGreedy } = require('../../engines/engine-2-dsa/greedy-room-allocation/greedyRoomAllocation');

function runTests() {
  const results = [];
  function test(id, scenario, fn) {
    try {
      const detail = fn();
      results.push({ id, engine: 'Engine 2 (DSA)', scenario, status: 'PASS', detail: detail || 'Verified' });
    } catch (err) {
      results.push({ id, engine: 'Engine 2 (DSA)', scenario, status: 'FAIL', detail: err.message });
    }
  }

  // --- 2.1 Interval Overlap Detection ---
  const baseSched = [{ id: 'S1', room_id: 1, interviewer_id: 10, start_time: '2026-11-20 10:00:00', end_time: '2026-11-20 11:00:00' }];

  test('DSA-INT-01', 'Two overlapping intervals detected as conflict', () => {
    const out = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 10:30:00', endTime: '2026-11-20 11:30:00', existingSchedules: baseSched });
    assert.equal(out.hasConflict, true);
    assert.equal(out.conflictCount, 1);
    return 'Overlap 10:30-11:30 vs 10:00-11:00 flagged';
  });

  test('DSA-INT-02', 'Non-overlapping disjoint intervals are clear', () => {
    const out = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 12:00:00', endTime: '2026-11-20 13:00:00', existingSchedules: baseSched });
    assert.equal(out.hasConflict, false);
    assert.equal(out.conflictCount, 0);
    return 'Disjoint 12:00-13:00 clear';
  });

  test('DSA-INT-03', 'Identical intervals detected as conflict', () => {
    const out = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 10:00:00', endTime: '2026-11-20 11:00:00', existingSchedules: baseSched });
    assert.equal(out.hasConflict, true);
    return 'Identical slot flagged as conflict';
  });

  test('DSA-INT-04', 'Adjacent boundary-touching intervals are NON-CONFLICTING per project policy', () => {
    const after = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 11:00:00', endTime: '2026-11-20 12:00:00', existingSchedules: baseSched });
    const before = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 09:00:00', endTime: '2026-11-20 10:00:00', existingSchedules: baseSched });
    assert.equal(after.hasConflict, false);
    assert.equal(before.hasConflict, false);
    return 'Adjacent 09:00-10:00 and 11:00-12:00 allowed';
  });

  test('DSA-INT-05', 'Nested interval inside existing slot detected as conflict', () => {
    const out = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 10:15:00', endTime: '2026-11-20 10:45:00', existingSchedules: baseSched });
    assert.equal(out.hasConflict, true);
    return 'Nested 10:15-10:45 flagged';
  });

  test('DSA-INT-06', 'Multiple overlapping intervals counted accurately', () => {
    const multi = [
      { id: 'S1', room_id: 1, start_time: '2026-11-20 10:00:00', end_time: '2026-11-20 11:00:00' },
      { id: 'S2', room_id: 1, start_time: '2026-11-20 10:45:00', end_time: '2026-11-20 12:00:00' }
    ];
    const out = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 10:30:00', endTime: '2026-11-20 11:30:00', existingSchedules: multi });
    assert.equal(out.hasConflict, true);
    assert.equal(out.conflictCount, 2);
    return 'conflictCount=2 for dual overlap';
  });

  test('DSA-INT-07', 'Empty existingSchedules returns no conflict', () => {
    const out = checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 10:00:00', endTime: '2026-11-20 11:00:00', existingSchedules: [] });
    assert.equal(out.hasConflict, false);
    assert.equal(out.totalEvaluated, 0);
    return 'Empty schedule list returned hasConflict=false';
  });

  test('DSA-INT-08', 'Invalid or inverted start/end values throw error', () => {
    assert.throws(() => checkIntervalConflict({ roomId: 1, startTime: 'bad', endTime: '2026-11-20 11:00:00', existingSchedules: [] }), /Invalid start or end/);
    assert.throws(() => checkIntervalConflict({ roomId: 1, startTime: '2026-11-20 11:00:00', endTime: '2026-11-20 10:00:00', existingSchedules: [] }), /strictly after/);
    return 'Invalid timestamp and inverted bounds rejected';
  });

  // --- 2.2 Greedy Room Allocation ---
  test('DSA-GRD-01', 'No interviews (empty array) throws error', () => {
    assert.throws(() => allocateRoomsGreedy([]), /non-empty array/);
    return 'Empty interview list rejected';
  });

  test('DSA-GRD-02', 'One interview requires exactly 1 room', () => {
    const out = allocateRoomsGreedy([{ id: 'I1', start: '10:00', end: '11:00' }]);
    assert.equal(out.totalRoomsRequired, 1);
    return '1 interview -> 1 room';
  });

  test('DSA-GRD-03', 'All interviews overlapping requires N rooms', () => {
    const out = allocateRoomsGreedy([
      { id: 'I1', start: '10:00', end: '11:00' },
      { id: 'I2', start: '10:15', end: '11:15' },
      { id: 'I3', start: '10:30', end: '11:30' }
    ]);
    assert.equal(out.totalRoomsRequired, 3);
    return '3 mutually overlapping interviews -> 3 rooms';
  });

  test('DSA-GRD-04', 'Sequential adjacent interviews reuse 1 room', () => {
    const out = allocateRoomsGreedy([
      { id: 'I1', start: '09:00', end: '10:00' },
      { id: 'I2', start: '10:00', end: '11:00' },
      { id: 'I3', start: '11:00', end: '12:00' }
    ]);
    assert.equal(out.totalRoomsRequired, 1);
    return '3 sequential interviews -> 1 room reused';
  });

  test('DSA-GRD-05', 'Partially overlapping interviews compute optimal minimum rooms (2)', () => {
    const out = allocateRoomsGreedy([
      { id: 'I1', start: '10:00', end: '11:00' },
      { id: 'I2', start: '10:00', end: '12:00' },
      { id: 'I3', start: '11:00', end: '12:00' },
      { id: 'I4', start: '12:00', end: '13:00' }
    ]);
    assert.equal(out.totalRoomsRequired, 2);
    return '4 intervals with max depth 2 -> 2 rooms';
  });

  test('DSA-GRD-06', 'Same start time with different durations allocates correctly', () => {
    const out = allocateRoomsGreedy([
      { id: 'I1', start: '10:00', end: '10:30' },
      { id: 'I2', start: '10:00', end: '12:00' },
      { id: 'I3', start: '10:30', end: '11:00' }
    ]);
    assert.equal(out.totalRoomsRequired, 2);
    return 'I3 reused I1 room at 10:30 -> 2 rooms';
  });

  test('DSA-GRD-07', 'Invalid interview time (end <= start) throws error', () => {
    assert.throws(() => allocateRoomsGreedy([{ id: 'BAD', start: '11:00', end: '10:00' }]), /Invalid time bounds/);
    return 'Inverted interview time rejected';
  });

  return results;
}

if (require.main === module) {
  const res = runTests();
  const failed = res.filter(r => r.status === 'FAIL');
  console.log(`Engine 2 (DSA): ${res.length - failed.length}/${res.length} Passed`);
  if (failed.length) {
    console.error(failed);
    process.exit(1);
  }
}

module.exports = { runTests };
