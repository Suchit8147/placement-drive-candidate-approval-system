const assert = require('node:assert/strict');
const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../../backend/.env') });
const db = require('../../backend/config/db');

async function runIntegrationTests() {
  const results = [];
  await db.initDB();

  if (!db.isMySQLConnected()) {
    results.push({
      id: 'DBMS-MYSQL-SKIP',
      engine: 'Engine 4 (DBMS - Live MySQL)',
      scenario: 'Live MySQL integration suite',
      status: 'SKIPPED',
      detail: 'MySQL unreachable in current environment (sandbox or XAMPP offline); not faked as PASS.'
    });
    return results;
  }

  async function test(id, scenario, fn) {
    try {
      const detail = await fn();
      results.push({ id, engine: 'Engine 4 (DBMS - Live MySQL)', scenario, status: 'PASS', detail: detail || 'Verified' });
    } catch (err) {
      results.push({ id, engine: 'Engine 4 (DBMS - Live MySQL)', scenario, status: 'FAIL', detail: err.message });
    }
  }

  // Real MySQL Transaction & Rollback Test
  await test('DBMS-MYSQL-TX-01', 'Real MySQL transaction ROLLBACK restores pre-transaction state', async () => {
    const conn = await db.getConnection();
    const testEmail = `tx_rollback_${Date.now()}@test.edu`;
    try {
      await conn.beginTransaction();
      await conn.query('INSERT INTO Users (email, password, role) VALUES (?, ?, ?)', [testEmail, 'hash', 'student']);
      await conn.rollback();
      const [rows] = await conn.query('SELECT * FROM Users WHERE email = ?', [testEmail]);
      assert.equal(rows.length, 0);
      return 'Inserted row rolled back cleanly (0 rows persisted)';
    } finally {
      conn.release();
    }
  });

  // Duplicate & Foreign Key Constraint Tests (self-contained)
  await test('DBMS-MYSQL-CONST-01', 'Duplicate email constraint & invalid FK rejected by MySQL', async () => {
    const conn = await db.getConnection();
    let dupUserId = null;
    const dupEmail = `dup_${Date.now()}@test.edu`;
    try {
      const [ins] = await conn.query('INSERT INTO Users (email, password, role) VALUES (?, ?, ?)', [dupEmail, 'hash', 'admin']);
      dupUserId = ins.insertId;

      await assert.rejects(
        () => conn.query('INSERT INTO Users (email, password, role) VALUES (?, ?, ?)', [dupEmail, 'hash', 'admin']),
        /Duplicate entry/
      );
      await assert.rejects(
        () => conn.query('INSERT INTO Applications (drive_id, student_id, status) VALUES (?, ?, ?)', [999999, 999999, 'applied']),
        /foreign key constraint fails/i
      );
      return 'ER_DUP_ENTRY and ER_NO_REFERENCED_ROW_2 enforced by MySQL';
    } finally {
      if (dupUserId) await conn.query('DELETE FROM Users WHERE id = ?', [dupUserId]);
      conn.release();
    }
  });

  // Stored Procedure & Trigger Test (self-contained with full cleanup)
  await test('DBMS-MYSQL-SP-01', 'sp_update_application_status updates Applications & fires trg_application_status_notification', async () => {
    const conn = await db.getConnection();
    let hrUserId = null;
    let studentUserId = null;
    try {
      const uniq = Date.now();
      const [hrRes] = await conn.query('INSERT INTO Users (email, password, role) VALUES (?, ?, ?)', [`hr_${uniq}@test.edu`, 'hash', 'hr']);
      hrUserId = hrRes.insertId;
      const [compRes] = await conn.query('INSERT INTO Companies (user_id, company_name) VALUES (?, ?)', [hrUserId, 'Test Corp']);
      const [driveRes] = await conn.query(
        'INSERT INTO PlacementDrives (company_id, title, job_role, ctc_lpa, min_cgpa, drive_date, status) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [compRes.insertId, 'Test Drive', 'SWE', 12.0, 7.0, '2026-12-30', 'active']
      );

      const [uRes] = await conn.query('INSERT INTO Users (email, password, role) VALUES (?, ?, ?)', [`sp_${uniq}@test.edu`, 'hash', 'student']);
      studentUserId = uRes.insertId;
      const [sRes] = await conn.query(
        'INSERT INTO Students (user_id, usn, name, department, cgpa, graduation_year) VALUES (?, ?, ?, ?, ?, ?)',
        [studentUserId, `1MS99${uniq % 100000}`, 'Test Candidate', 'Computer Science', 8.5, 2026]
      );
      const [aRes] = await conn.query('INSERT INTO Applications (drive_id, student_id, status) VALUES (?, ?, ?)', [driveRes.insertId, sRes.insertId, 'applied']);
      const testAppId = aRes.insertId;

      await conn.query('CALL sp_update_application_status(?, ?, ?, @rows, @msg)', [testAppId, 'shortlisted', 'Integration test']);
      const [[out]] = await conn.query('SELECT @rows AS rows_affected, @msg AS message');
      assert.equal(out.rows_affected, 1);

      const [[appRow]] = await conn.query('SELECT status FROM Applications WHERE id = ?', [testAppId]);
      assert.equal(appRow.status, 'shortlisted');

      const [notifs] = await conn.query('SELECT * FROM Notifications WHERE user_id = ?', [studentUserId]);
      assert.ok(notifs.length >= 1, 'Expected trigger-generated notification');

      // Missing record case
      await conn.query('CALL sp_update_application_status(?, ?, ?, @r2, @m2)', [9999999, 'selected', 'Missing']);
      const [[out2]] = await conn.query('SELECT @r2 AS rows_affected, @m2 AS message');
      assert.equal(out2.rows_affected, 0);

      return 'Stored procedure updated row, trigger inserted notification, missing ID returned 0 rows';
    } finally {
      if (studentUserId) await conn.query('DELETE FROM Users WHERE id = ?', [studentUserId]);
      if (hrUserId) await conn.query('DELETE FROM Users WHERE id = ?', [hrUserId]);
      conn.release();
    }
  });

  return results;
}

if (require.main === module) {
  runIntegrationTests().then((res) => {
    const failed = res.filter(r => r.status === 'FAIL');
    console.log('MySQL Integration Results:', res);
    if (failed.length) process.exit(1);
    process.exit(0);
  });
}

module.exports = { runIntegrationTests };
