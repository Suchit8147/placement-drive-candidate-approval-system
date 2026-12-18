const db = require('../config/db');

async function callProcedure(callSql, params, outSelectSql) {
  const conn = await db.getConnection();
  try {
    await conn.query(callSql, params);
    const [outRows] = await conn.query(outSelectSql);
    return outRows && outRows[0] ? outRows[0] : {};
  } finally {
    conn.release();
  }
}

function ensureMySQL(res) {
  if (!db.isMySQLConnected()) {
    res.status(503).json({
      success: false,
      message: 'MySQL is not connected. Stored procedures require live XAMPP MySQL.'
    });
    return false;
  }
  return true;
}

// GET /api/dbms/procedures
async function listStoredProcedures(req, res) {
  if (!ensureMySQL(res)) return;
  try {
    const rows = await db.query(
      'SELECT Name, Type, Definer, Created, Modified, Security_type FROM mysql.proc WHERE db = DATABASE() ORDER BY Name ASC'
    ).catch(async () => db.query('SHOW PROCEDURE STATUS WHERE Db = DATABASE()'));

    return res.json({
      success: true,
      database: process.env.DB_NAME || 'placement_management',
      procedures: (rows || []).map(r => ({
        name: r.Name,
        type: r.Type,
        securityType: r.Security_type,
        created: r.Created,
        modified: r.Modified
      }))
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'Failed to list stored procedures: ' + err.message });
  }
}

// POST /api/dbms/procedures/approve -> sp_approve_candidate
async function approveCandidateViaProcedure(req, res) {
  if (!ensureMySQL(res)) return;
  try {
    const { applicationId, officerName = 'Placement Officer', remarks = null } = req.body || {};
    const appId = parseInt(applicationId, 10);
    if (isNaN(appId)) {
      return res.status(400).json({ success: false, message: 'Valid applicationId is required.' });
    }

    const out = await callProcedure(
      'CALL sp_approve_candidate(?, ?, ?, @p_success, @p_message)',
      [appId, officerName, remarks],
      'SELECT @p_success AS procSuccess, @p_message AS procMessage'
    );

    const ok = Boolean(out.procSuccess);
    return res.status(ok ? 200 : 400).json({
      success: ok,
      procedure: 'sp_approve_candidate',
      message: out.procMessage,
      output: out
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'sp_approve_candidate error: ' + err.message });
  }
}

// POST /api/dbms/procedures/status -> sp_update_application_status
async function updateStatusViaProcedure(req, res) {
  if (!ensureMySQL(res)) return;
  try {
    const { applicationId, newStatus, remarks = null } = req.body || {};
    const appId = parseInt(applicationId, 10);
    if (isNaN(appId) || !newStatus) {
      return res.status(400).json({ success: false, message: 'applicationId and newStatus are required.' });
    }

    const out = await callProcedure(
      'CALL sp_update_application_status(?, ?, ?, @p_rows_affected, @p_message)',
      [appId, String(newStatus), remarks],
      'SELECT @p_rows_affected AS rowsAffected, @p_message AS procMessage'
    );

    const ok = Number(out.rowsAffected) > 0 || String(out.procMessage || '').startsWith('Success:');
    return res.status(ok ? 200 : 400).json({
      success: ok,
      procedure: 'sp_update_application_status',
      rowsAffected: Number(out.rowsAffected || 0),
      message: out.procMessage
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'sp_update_application_status error: ' + err.message });
  }
}

// POST /api/dbms/procedures/schedule -> sp_schedule_interview
async function scheduleInterviewViaProcedure(req, res) {
  if (!ensureMySQL(res)) return;
  try {
    const { applicationId, roundId, roomId, interviewerId, startTime, endTime, notes = null } = req.body || {};
    const appId = parseInt(applicationId, 10);
    const rId = parseInt(roundId, 10);
    const rmId = parseInt(roomId, 10);
    const invId = parseInt(interviewerId, 10);

    if ([appId, rId, rmId, invId].some(isNaN) || !startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: 'applicationId, roundId, roomId, interviewerId, startTime, and endTime are required.'
      });
    }

    const out = await callProcedure(
      'CALL sp_schedule_interview(?, ?, ?, ?, ?, ?, ?, @p_schedule_id, @p_success, @p_message)',
      [appId, rId, rmId, invId, startTime, endTime, notes],
      'SELECT @p_schedule_id AS scheduleId, @p_success AS procSuccess, @p_message AS procMessage'
    );

    const ok = Boolean(out.procSuccess);
    return res.status(ok ? 201 : 409).json({
      success: ok,
      procedure: 'sp_schedule_interview',
      scheduleId: out.scheduleId || null,
      message: out.procMessage
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'sp_schedule_interview error: ' + err.message });
  }
}

// POST /api/dbms/procedures/result -> sp_record_interview_result
async function recordResultViaProcedure(req, res) {
  if (!ensureMySQL(res)) return;
  try {
    const { applicationId, scheduleId = null, totalScore, decision, remarks = null } = req.body || {};
    const appId = parseInt(applicationId, 10);
    const schedId = scheduleId ? parseInt(scheduleId, 10) : null;
    const score = totalScore !== undefined ? parseFloat(totalScore) : NaN;

    if (isNaN(appId) || isNaN(score) || !decision) {
      return res.status(400).json({
        success: false,
        message: 'applicationId, totalScore, and decision are required.'
      });
    }

    const out = await callProcedure(
      'CALL sp_record_interview_result(?, ?, ?, ?, ?, @p_result_id, @p_success, @p_message)',
      [appId, schedId, score, String(decision), remarks],
      'SELECT @p_result_id AS resultId, @p_success AS procSuccess, @p_message AS procMessage'
    );

    const ok = Boolean(out.procSuccess);
    return res.status(ok ? 201 : 400).json({
      success: ok,
      procedure: 'sp_record_interview_result',
      resultId: out.resultId || null,
      message: out.procMessage
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'sp_record_interview_result error: ' + err.message });
  }
}

// POST /api/dbms/procedures/final-selection -> sp_mark_final_selection
async function markFinalSelectionViaProcedure(req, res) {
  if (!ensureMySQL(res)) return;
  try {
    const { applicationId, finalStatus, officerName = 'Placement Officer', remarks = null } = req.body || {};
    const appId = parseInt(applicationId, 10);
    if (isNaN(appId) || !finalStatus) {
      return res.status(400).json({ success: false, message: 'applicationId and finalStatus are required.' });
    }

    const out = await callProcedure(
      'CALL sp_mark_final_selection(?, ?, ?, ?, @p_success, @p_message)',
      [appId, String(finalStatus), officerName, remarks],
      'SELECT @p_success AS procSuccess, @p_message AS procMessage'
    );

    const ok = Boolean(out.procSuccess);
    return res.status(ok ? 200 : 400).json({
      success: ok,
      procedure: 'sp_mark_final_selection',
      message: out.procMessage
    });
  } catch (err) {
    return res.status(500).json({ success: false, message: 'sp_mark_final_selection error: ' + err.message });
  }
}

module.exports = {
  listStoredProcedures,
  approveCandidateViaProcedure,
  updateStatusViaProcedure,
  scheduleInterviewViaProcedure,
  recordResultViaProcedure,
  markFinalSelectionViaProcedure
};
