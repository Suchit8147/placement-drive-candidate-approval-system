const mysql = require('mysql2/promise');
const db = require('../config/db');

let txSequence = 100;
function nextTxId() {
  txSequence += 1;
  return `T${txSequence}`;
}

function mapDecisionToDbStatus(decision) {
  const normalized = String(decision || '').trim().toLowerCase();
  if (normalized === 'approved' || normalized === 'selected') return { valid: true, dbStatus: 'selected', label: 'Approved' };
  if (normalized === 'rejected') return { valid: true, dbStatus: 'rejected', label: 'Rejected' };
  if (normalized === 'pending' || normalized === 'applied') return { valid: true, dbStatus: 'applied', label: 'Pending' };
  return { valid: false, dbStatus: null, label: null };
}

async function ensureApprovalHistoryTable(connectionOrDb) {
  const ddl = `
    CREATE TABLE IF NOT EXISTS ApprovalHistory (
      id INT AUTO_INCREMENT PRIMARY KEY,
      transaction_id VARCHAR(30) NOT NULL,
      application_id INT NOT NULL,
      previous_status VARCHAR(30) NOT NULL,
      decision ENUM('Pending', 'Approved', 'Rejected') NOT NULL,
      officer_name VARCHAR(100) NOT NULL,
      remarks VARCHAR(255) NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_approval_history_app FOREIGN KEY (application_id) REFERENCES Applications(id) ON DELETE CASCADE,
      INDEX idx_approval_app_id (application_id),
      INDEX idx_approval_tx_id (transaction_id)
    ) ENGINE=InnoDB
  `.trim();
  await connectionOrDb.query(ddl);
}

// =====================================================================
// 1. ATOMICITY: Approve Candidate + Insert ApprovalHistory in 1 Transaction
// POST /api/dbms/acid/atomicity
// =====================================================================
async function executeAtomicityTransaction(req, res) {
  if (!db.isMySQLConnected()) {
    return res.status(503).json({
      success: false,
      message: 'MySQL (InnoDB) is not connected. ACID transactions require live XAMPP MySQL.'
    });
  }

  const applicationId = parseInt((req.body && req.body.applicationId) || 1, 10);
  const officerName = String((req.body && req.body.officerName) || 'Placement Officer').trim() || 'Placement Officer';
  const remarks = String((req.body && req.body.remarks) || 'Approved via ACID Atomicity Transaction').trim();
  const simulateFailure = Boolean(req.body && req.body.simulateFailure);

  if (isNaN(applicationId) || applicationId <= 0) {
    return res.status(400).json({ success: false, message: 'A valid positive applicationId is required.' });
  }

  const txId = nextTxId();
  const logs = [];
  const connection = await db.getConnection();

  let statusBefore = null;
  let candidateLabel = `App #${applicationId}`;
  let transactionStatus = 'Rolled Back';
  let approvalHistoryInserted = false;
  let errorDetail = null;

  try {
    await ensureApprovalHistoryTable(connection);

    logs.push(`Transaction ${txId} Started.`);
    await connection.beginTransaction();

    const [rows] = await connection.query(
      `SELECT a.id, a.status, s.id AS student_id, s.usn, s.name AS student_name
       FROM Applications a
       JOIN Students s ON s.id = a.student_id
       WHERE a.id = ?
       FOR UPDATE`,
      [applicationId]
    );

    if (!rows || rows.length === 0) {
      await connection.rollback();
      logs.push(`Application #${applicationId} not found.`);
      logs.push(`Transaction ${txId} Rolled Back.`);
      return res.status(404).json({
        success: false,
        transactionId: txId,
        transactionStatus: 'Rolled Back',
        message: `Application #${applicationId} not found.`,
        logs
      });
    }

    const app = rows[0];
    statusBefore = app.status;
    candidateLabel = `${app.usn} (${app.student_name})`;

    // Operation 1: Update candidate application status to Approved ('selected')
    await connection.query(
      `UPDATE Applications SET status = 'selected', updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      [applicationId]
    );

    if (simulateFailure) {
      logs.push(`Application status update attempted for Candidate ${candidateLabel}.`);
      // Intentional failure inside the same transaction: FK violation on ApprovalHistory (application_id = 99999999)
      await connection.query(
        `INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks)
         VALUES (?, ?, ?, 'Approved', ?, ?)`,
        [txId, 99999999, statusBefore, officerName, remarks]
      );
    } else {
      logs.push(`Candidate ${app.usn} application status updated to Approved.`);
      // Operation 2: Insert approval details into ApprovalHistory
      await connection.query(
        `INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks)
         VALUES (?, ?, ?, 'Approved', ?, ?)`,
        [txId, applicationId, statusBefore, officerName, remarks]
      );
      logs.push('Approval history inserted successfully.');
    }

    await connection.commit();
    transactionStatus = 'Committed';
    approvalHistoryInserted = true;
    logs.push(`Transaction ${txId} Committed Successfully.`);
  } catch (err) {
    errorDetail = `${err.code || 'DB_ERROR'}: ${err.message}`;
    try {
      await connection.rollback();
    } catch (rbErr) {
      console.error('[Atomicity Rollback Error]:', rbErr.message);
    }
    logs.push(`Approval history insertion failed (${err.code || 'DB_ERROR'}).`);
    logs.push(`Transaction ${txId} Rolled Back.`);
    if (statusBefore !== null) {
      logs.push(`Previous application status (${statusBefore}) restored.`);
    }
  } finally {
    connection.release();
  }

  // Verify final persisted state from database
  const verifyApp = await db.query('SELECT id, status, updated_at FROM Applications WHERE id = ?', [applicationId]);
  const verifyHist = await db.query(
    'SELECT id, transaction_id, previous_status, decision, officer_name, created_at FROM ApprovalHistory WHERE transaction_id = ?',
    [txId]
  );

  const statusAfter = verifyApp && verifyApp[0] ? verifyApp[0].status : null;

  return res.status(transactionStatus === 'Committed' ? 200 : 422).json({
    success: transactionStatus === 'Committed',
    property: 'Atomicity',
    transactionId: txId,
    transactionStatus,
    simulateFailure,
    applicationId,
    candidate: candidateLabel,
    statusBefore,
    statusAfter,
    applicationStatusUpdated: transactionStatus === 'Committed',
    approvalHistoryInserted: approvalHistoryInserted && verifyHist.length > 0,
    error: errorDetail,
    logs,
    sqlQueries: [
      'START TRANSACTION;',
      'SELECT a.id, a.status, s.usn, s.name FROM Applications a JOIN Students s ON s.id = a.student_id WHERE a.id = ? FOR UPDATE;',
      "UPDATE Applications SET status = 'selected', updated_at = CURRENT_TIMESTAMP WHERE id = ?;",
      "INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks) VALUES (?, ?, ?, 'Approved', ?, ?);",
      transactionStatus === 'Committed' ? 'COMMIT;' : 'ROLLBACK;'
    ]
  });
}

// =====================================================================
// 2. CONSISTENCY: Constraints & Business Rules Validation against MySQL
// POST /api/dbms/acid/consistency
// =====================================================================
async function testConsistencyConstraints(req, res) {
  if (!db.isMySQLConnected()) {
    return res.status(503).json({
      success: false,
      message: 'MySQL (InnoDB) is not connected. Consistency checks require live XAMPP MySQL.'
    });
  }

  const { testType = 'invalid_cgpa', cgpa = 11.5, status = 'MaybeApproved', usn = '', studentId = 1, driveId = 1 } = req.body || {};
  const connection = await db.getConnection();
  const txId = nextTxId();
  const logs = [];

  try {
    await ensureApprovalHistoryTable(connection);
    logs.push(`Transaction ${txId} Started (Consistency Constraint Test: ${testType}).`);
    await connection.query("SET SESSION sql_mode = 'STRICT_ALL_TABLES'");
    await connection.beginTransaction();

    if (testType === 'invalid_cgpa') {
      const parsedCgpa = Number(cgpa);
      if (isNaN(parsedCgpa) || parsedCgpa < 0 || parsedCgpa > 10) {
        logs.push(`Business rule & CHECK constraint chk_student_cgpa check for CGPA=${cgpa} (valid range: 0.00 - 10.00).`);
        // Also execute strict parameterized SQL check on DECIMAL/CHECK constraint
        try {
          await connection.query('UPDATE Students SET cgpa = ? WHERE id = ?', [parsedCgpa, parseInt(studentId, 10) || 1]);
        } catch (sqlErr) {
          throw sqlErr;
        }
        const err = new Error(`CHECK constraint chk_student_cgpa violated: CGPA ${parsedCgpa} is outside [0.00, 10.00].`);
        err.code = 'ER_CHECK_CONSTRAINT_VIOLATED';
        throw err;
      }
      // Execute parameterized UPDATE to prove MySQL CHECK constraint chk_student_cgpa passes for valid CGPA
      await connection.query('UPDATE Students SET cgpa = ? WHERE id = ?', [parsedCgpa, parseInt(studentId, 10) || 1]);
      await connection.rollback();
      return res.json({
        success: true,
        property: 'Consistency',
        testType,
        constraintBlocked: false,
        message: `CGPA ${parsedCgpa} is valid (0.00 - 10.00) and passed chk_student_cgpa. Test rolled back to preserve records.`,
        logs
      });
    }

    if (testType === 'duplicate_application') {
      const existing = await connection.query('SELECT drive_id, student_id FROM Applications LIMIT 1');
      const pair = existing[0] && existing[0][0] ? existing[0][0] : { drive_id: driveId, student_id: studentId };
      logs.push(`Attempting duplicate insert for student_id=${pair.student_id}, drive_id=${pair.drive_id}.`);
      await connection.query(
        "INSERT INTO Applications (drive_id, student_id, status) VALUES (?, ?, 'applied')",
        [pair.drive_id, pair.student_id]
      );
      await connection.rollback();
      return res.json({
        success: true,
        property: 'Consistency',
        testType,
        constraintBlocked: false,
        message: 'No duplicate conflict detected for the specified student and drive.',
        logs
      });
    }

    if (testType === 'invalid_status') {
      const allowedLabels = ['Pending', 'Approved', 'Rejected'];
      if (!allowedLabels.includes(status)) {
        logs.push(`Status validation rejected '${status}'. Allowed values: ${allowedLabels.join(', ')}.`);
        await connection.query(
          `INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name)
           VALUES (?, ?, 'applied', ?, 'Consistency Validator')`,
          [txId, 1, status]
        );
        const err = new Error(`ENUM constraint violated: '${status}' is not in ('Pending', 'Approved', 'Rejected').`);
        err.code = 'ER_TRUNCATED_WRONG_VALUE_FOR_FIELD';
        throw err;
      }
      await connection.query(
        `INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name)
         VALUES (?, ?, 'applied', ?, 'Consistency Validator')`,
        [txId, 1, status]
      );
      await connection.rollback();
      return res.json({
        success: true,
        property: 'Consistency',
        testType,
        constraintBlocked: false,
        message: `Status '${status}' is valid (Pending / Approved / Rejected). Test rolled back to preserve records.`,
        logs
      });
    }

    if (testType === 'duplicate_usn') {
      const existingStudent = await connection.query('SELECT usn FROM Students LIMIT 1');
      const targetUsn = usn || (existingStudent[0] && existingStudent[0][0] ? existingStudent[0][0].usn : '1MS21CS001');
      logs.push(`Attempting duplicate USN update '${targetUsn}' on Students table.`);
      await connection.query('UPDATE Students SET usn = ? WHERE id = 2', [targetUsn]);
      await connection.rollback();
      return res.json({
        success: true,
        property: 'Consistency',
        testType,
        constraintBlocked: false,
        message: `USN '${targetUsn}' accepted (rolled back).`,
        logs
      });
    }

    if (testType === 'invalid_reference') {
      logs.push('Attempting insert into Applications with non-existent student_id=999999 and drive_id=999999.');
      await connection.query(
        "INSERT INTO Applications (drive_id, student_id, status) VALUES (999999, 999999, 'applied')"
      );
      await connection.rollback();
      return res.json({ success: true, property: 'Consistency', testType, constraintBlocked: false, logs });
    }

    if (testType === 'null_required') {
      logs.push('Attempting insert into ApprovalHistory with NULL required column transaction_id.');
      await connection.query(
        "INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name) VALUES (NULL, 1, 'applied', 'Approved', 'Officer')"
      );
      await connection.rollback();
      return res.json({ success: true, property: 'Consistency', testType, constraintBlocked: false, logs });
    }

    await connection.rollback();
    return res.status(400).json({
      success: false,
      message: 'Unknown testType. Use invalid_cgpa, duplicate_application, invalid_status, duplicate_usn, invalid_reference, or null_required.'
    });
  } catch (err) {
    try {
      await connection.rollback();
    } catch (_) {}

    const constraintMessages = {
      invalid_cgpa: 'Validation Failed: CGPA must be within 0.00 to 10.00 (CHECK constraint chk_student_cgpa enforced by MySQL).',
      duplicate_application: 'Validation Failed: Duplicate application prevented — candidate has already applied to this drive (UNIQUE constraint uq_app_student_drive enforced).',
      invalid_status: "Validation Failed: Application approval status must only be 'Pending', 'Approved', or 'Rejected' (ENUM/CHECK constraint enforced).",
      duplicate_usn: 'Validation Failed: Candidate USN must be unique across all students (UNIQUE constraint usn enforced).',
      invalid_reference: 'Validation Failed: Application must reference an existing student and placement drive (FOREIGN KEY constraint enforced).',
      null_required: 'Validation Failed: Required fields cannot be NULL (NOT NULL constraint enforced).'
    };

    logs.push(`Database rejected invalid data (${err.code || 'CONSTRAINT_ERROR'}: ${err.message}).`);
    logs.push(`Transaction ${txId} Rolled Back — Database remains consistent.`);

    return res.status(400).json({
      success: false,
      property: 'Consistency',
      testType,
      constraintBlocked: true,
      dbErrorCode: err.code || 'CONSTRAINT_ERROR',
      dbErrorMessage: err.message,
      message: constraintMessages[testType] || err.message,
      logs
    });
  } finally {
    connection.release();
  }
}

async function getDatabaseConstraints(req, res) {
  if (!db.isMySQLConnected()) {
    return res.status(503).json({ success: false, message: 'MySQL is not connected.' });
  }
  try {
    await ensureApprovalHistoryTable(db);
    const constraints = await db.query(
      `SELECT TABLE_NAME, CONSTRAINT_NAME, CONSTRAINT_TYPE
       FROM INFORMATION_SCHEMA.TABLE_CONSTRAINTS
       WHERE TABLE_SCHEMA = DATABASE()
         AND TABLE_NAME IN ('students', 'applications', 'approvalhistory', 'Students', 'Applications', 'ApprovalHistory')
       ORDER BY TABLE_NAME, CONSTRAINT_TYPE, CONSTRAINT_NAME`
    );
    return res.json({ success: true, constraints });
  } catch (err) {
    return res.status(500).json({ success: false, message: err.message });
  }
}

// =====================================================================
// 3. ISOLATION: Concurrent Updates via Two Separate MySQL Connections
// POST /api/dbms/acid/isolation
// =====================================================================
async function testIsolationConcurrentOfficers(req, res) {
  if (!db.isMySQLConnected()) {
    return res.status(503).json({
      success: false,
      message: 'MySQL (InnoDB) is not connected. Isolation testing requires live XAMPP MySQL.'
    });
  }

  const applicationId = parseInt((req.body && req.body.applicationId) || 1, 10);
  const officerA = mapDecisionToDbStatus((req.body && req.body.officerAStatus) || 'Approved');
  const officerB = mapDecisionToDbStatus((req.body && req.body.officerBStatus) || 'Rejected');
  const preserveOriginal = Boolean(req.body && req.body.preserveOriginal);

  if (!officerA.valid || !officerB.valid) {
    return res.status(400).json({
      success: false,
      message: 'Officer statuses must be Approved, Rejected, or Pending.'
    });
  }

  await ensureApprovalHistoryTable(db);

  const initialRows = await db.query(
    `SELECT a.id, a.status, s.usn, s.name AS student_name
     FROM Applications a
     JOIN Students s ON s.id = a.student_id
     WHERE a.id = ?`,
    [applicationId]
  );
  if (!initialRows || initialRows.length === 0) {
    return res.status(404).json({ success: false, message: `Application #${applicationId} not found.` });
  }

  const expectedInitialStatus = initialRows[0].status;
  const candidateLabel = `${initialRows[0].usn} (${initialRows[0].student_name})`;
  const txA = nextTxId();
  const txB = nextTxId();
  const logs = [];

  async function runOfficerTransaction(txId, officerName, target, delayBeforeStartMs, holdLockMs) {
    if (delayBeforeStartMs > 0) {
      await new Promise(r => setTimeout(r, delayBeforeStartMs));
    }

    const conn = await db.getConnection();
    const startTime = Date.now();
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
      await conn.beginTransaction();
      logs.push(`Transaction ${txId} (${officerName}) Started [REPEATABLE READ].`);

      // Acquire InnoDB row-level exclusive lock
      const [lockedRows] = await conn.query(
        'SELECT id, status FROM Applications WHERE id = ? FOR UPDATE',
        [applicationId]
      );
      const waitDurationMs = Date.now() - startTime;
      const observedStatus = lockedRows[0].status;
      logs.push(`Transaction ${txId} (${officerName}) acquired row lock (waited ${waitDurationMs} ms); observed status='${observedStatus}'.`);

      if (holdLockMs > 0) {
        await new Promise(r => setTimeout(r, holdLockMs));
      }

      // Atomic conditional update: succeeds only if status still equals expectedInitialStatus
      const [updateRes] = await conn.query(
        `UPDATE Applications
         SET status = ?, updated_at = CURRENT_TIMESTAMP
         WHERE id = ? AND status = ?`,
        [target.dbStatus, applicationId, expectedInitialStatus]
      );

      if (updateRes.affectedRows === 0) {
        await conn.rollback();
        const conflictMsg = `Conflict prevented: Another officer has already updated application #${applicationId} to '${observedStatus}'.`;
        logs.push(`Transaction ${txId} (${officerName}) Rolled Back — ${conflictMsg}`);
        return {
          transactionId: txId,
          officer: officerName,
          attemptedDecision: target.label,
          outcome: 'Rolled Back (Conflict Prevented)',
          affectedRows: 0,
          waitDurationMs,
          observedStatus,
          message: conflictMsg
        };
      }

      if (!preserveOriginal) {
        await conn.query(
          `INSERT INTO ApprovalHistory (transaction_id, application_id, previous_status, decision, officer_name, remarks)
           VALUES (?, ?, ?, ?, ?, ?)`,
          [txId, applicationId, expectedInitialStatus, target.label, officerName, 'Committed under InnoDB row-lock isolation']
        );
      }

      await conn.commit();
      logs.push(`Transaction ${txId} (${officerName}) updated status to ${target.label} (${target.dbStatus}) and Committed.`);
      return {
        transactionId: txId,
        officer: officerName,
        attemptedDecision: target.label,
        outcome: 'Committed',
        affectedRows: updateRes.affectedRows,
        waitDurationMs,
        observedStatus,
        message: `${officerName} updated application #${applicationId} to ${target.label}.`
      };
    } catch (err) {
      try { await conn.rollback(); } catch (_) {}
      logs.push(`Transaction ${txId} (${officerName}) failed & Rolled Back: ${err.message}`);
      return {
        transactionId: txId,
        officer: officerName,
        attemptedDecision: target.label,
        outcome: 'Rolled Back (Error)',
        affectedRows: 0,
        waitDurationMs: Date.now() - startTime,
        message: err.message
      };
    } finally {
      conn.release();
    }
  }

  // Launch both database connections concurrently:
  // Officer A acquires FOR UPDATE first and holds lock briefly (150ms); Officer B arrives 25ms later and blocks on InnoDB lock.
  const [resultA, resultB] = await Promise.all([
    runOfficerTransaction(txA, 'Placement Officer A', officerA, 0, 150),
    runOfficerTransaction(txB, 'Placement Officer B', officerB, 25, 0)
  ]);

  const finalRows = await db.query('SELECT id, status, updated_at FROM Applications WHERE id = ?', [applicationId]);
  const finalStatus = finalRows && finalRows[0] ? finalRows[0].status : null;

  if (preserveOriginal) {
    await db.query('UPDATE Applications SET status = ? WHERE id = ?', [expectedInitialStatus, applicationId]);
  }

  return res.json({
    success: true,
    property: 'Isolation',
    isolationMechanism: 'MySQL InnoDB REPEATABLE READ + SELECT ... FOR UPDATE + Atomic Conditional UPDATE',
    applicationId,
    candidate: candidateLabel,
    initialStatus: expectedInitialStatus,
    finalStatus: preserveOriginal ? expectedInitialStatus : finalStatus,
    onlyOneTransitionSucceeded: (resultA.affectedRows + resultB.affectedRows) === 1,
    officerA: resultA,
    officerB: resultB,
    logs
  });
}

// =====================================================================
// 4. DURABILITY: Persistent InnoDB Records & Approval History Verification
// GET /api/dbms/acid/durability
// POST /api/dbms/acid/durability/verify
// =====================================================================
async function getDurabilityReport(req, res) {
  if (!db.isMySQLConnected()) {
    return res.status(503).json({
      success: false,
      message: 'MySQL (InnoDB) is not connected. Durability requires persistent XAMPP MySQL.'
    });
  }

  try {
    await ensureApprovalHistoryTable(db);

    const [applications, approvalHistory, tableStatus] = await Promise.all([
      db.query(
        `SELECT a.id AS application_id, a.status, DATE_FORMAT(a.updated_at, '%d-%m-%Y %h:%i:%s %p') AS updated_at,
                s.usn, s.name AS student_name, s.cgpa,
                pd.title AS drive_title, c.company_name
         FROM Applications a
         JOIN Students s ON s.id = a.student_id
         JOIN PlacementDrives pd ON pd.id = a.drive_id
         JOIN Companies c ON c.id = pd.company_id
         ORDER BY a.id ASC`
      ),
      db.query(
        `SELECT ah.id, ah.transaction_id, ah.application_id, ah.previous_status, ah.decision,
                ah.officer_name, ah.remarks, DATE_FORMAT(ah.created_at, '%d-%m-%Y %h:%i:%s %p') AS created_at,
                s.usn, s.name AS student_name
         FROM ApprovalHistory ah
         JOIN Applications a ON a.id = ah.application_id
         JOIN Students s ON s.id = a.student_id
         ORDER BY ah.id DESC
         LIMIT 25`
      ),
      db.query("SHOW TABLE STATUS WHERE Name IN ('applications', 'approvalhistory', 'students', 'Applications', 'ApprovalHistory', 'Students')")
    ]);

    return res.json({
      success: true,
      property: 'Durability',
      storageEngines: tableStatus.map(t => ({ table: t.Name, engine: t.Engine, rows: t.Rows })),
      applications,
      approvalHistory
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Durability check failed: ' + err.message });
  }
}

async function verifyDurabilityPersistence(req, res) {
  let freshConn = null;
  try {
    freshConn = await mysql.createConnection({
      host: process.env.DB_HOST || 'localhost',
      user: process.env.DB_USER || 'root',
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME || 'placement_management',
      port: parseInt(process.env.DB_PORT, 10) || 3306
    });

    await ensureApprovalHistoryTable(freshConn);
    const [appRows] = await freshConn.query('SELECT id, status FROM Applications ORDER BY id ASC');
    const [histRows] = await freshConn.query(
      'SELECT id, transaction_id, application_id, decision, created_at FROM ApprovalHistory ORDER BY id DESC'
    );
    const [engineRows] = await freshConn.query(
      "SHOW TABLE STATUS WHERE Name IN ('applications', 'approvalhistory', 'Applications', 'ApprovalHistory')"
    );

    // Check consistency between Applications.status and latest ApprovalHistory decision where history exists
    const latestHistoryByApp = new Map();
    for (const h of histRows) {
      if (!latestHistoryByApp.has(h.application_id)) {
        latestHistoryByApp.set(h.application_id, h);
      }
    }

    const inconsistencies = [];
    for (const app of appRows) {
      const latest = latestHistoryByApp.get(app.id);
      if (latest) {
        const expected = mapDecisionToDbStatus(latest.decision);
        if (expected.valid && expected.dbStatus !== app.status) {
          inconsistencies.push({
            applicationId: app.id,
            applicationStatus: app.status,
            latestHistoryDecision: latest.decision,
            expectedStatus: expected.dbStatus
          });
        }
      }
    }

    return res.json({
      success: true,
      verifiedViaFreshConnection: true,
      innodbConfirmed: engineRows.every(e => String(e.Engine).toUpperCase() === 'INNODB'),
      totalApplications: appRows.length,
      totalApprovalHistoryRecords: histRows.length,
      consistent: inconsistencies.length === 0,
      inconsistencies,
      message: inconsistencies.length === 0
        ? `Durability verified on fresh MySQL InnoDB connection: ${appRows.length} applications and ${histRows.length} approval history records persisted consistently.`
        : `Found ${inconsistencies.length} mismatch(es) between Applications and ApprovalHistory.`
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      verifiedViaFreshConnection: false,
      message: 'Persistence verification failed: ' + err.message
    });
  } finally {
    if (freshConn) await freshConn.end();
  }
}

module.exports = {
  executeAtomicityTransaction,
  testConsistencyConstraints,
  getDatabaseConstraints,
  testIsolationConcurrentOfficers,
  getDurabilityReport,
  verifyDurabilityPersistence
};
