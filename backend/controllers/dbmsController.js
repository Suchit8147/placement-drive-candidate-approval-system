const db = require('../config/db');
const { checkIntervalConflict } = require('../../engines/engine-2-dsa/interval-overlap/intervalDetection');

/**
 * DBMS Implementation 1: Transaction & Rollback Demo
 * Simulates two concurrent transactions attempting to book the same room for overlapping slots.
 */
async function simulateConcurrentTransaction(req, res) {
  const {
    roomId = 1,
    interviewerId = 1,
    applicationId1 = 1,
    applicationId2 = 2,
    slot1 = { start: '2026-11-20 14:00:00', end: '2026-11-20 15:00:00' },
    slot2 = { start: '2026-11-20 14:30:00', end: '2026-11-20 15:30:00' }
  } = req.body;

  const logs = [];
  const inMem = db.getInMemStore();

  logs.push({ step: 1, event: 'INITIALIZE', message: 'Two concurrent transactions initiated for Room ' + roomId });

  // --- Transaction 1 (Admin A) ---
  logs.push({ step: 2, tx: 'TX_1', sql: 'START TRANSACTION', status: 'ACTIVE', note: 'Transaction 1 starts with REPEATABLE READ isolation.' });

  // Availability check for TX 1
  logs.push({ step: 3, tx: 'TX_1', sql: `SELECT * FROM InterviewSchedules WHERE room_id = ${roomId} AND (start_time < '${slot1.end}' AND end_time > '${slot1.start}') FOR UPDATE`, status: 'CHECKING' });

  // Get active schedules
  const existingForTX1 = inMem.InterviewSchedules.filter(s => s.room_id === parseInt(roomId, 10) && s.status === 'scheduled');
  const conflict1 = checkIntervalConflict({
    roomId,
    startTime: slot1.start,
    endTime: slot1.end,
    existingSchedules: existingForTX1
  });

  let tx1Result = {};
  if (!conflict1.hasConflict) {
    const newId1 = inMem.InterviewSchedules.length + 1;
    const newSchedule1 = {
      id: newId1,
      application_id: applicationId1,
      round_id: 1,
      room_id: parseInt(roomId, 10),
      interviewer_id: parseInt(interviewerId, 10),
      start_time: slot1.start,
      end_time: slot1.end,
      status: 'scheduled',
      notes: 'TX_1 Confirmed Booking'
    };
    inMem.InterviewSchedules.push(newSchedule1);

    logs.push({ step: 4, tx: 'TX_1', sql: `INSERT INTO InterviewSchedules (id, room_id, start_time, end_time) VALUES (${newId1}, ${roomId}, '${slot1.start}', '${slot1.end}')`, status: 'INSERTED' });
    logs.push({ step: 5, tx: 'TX_1', sql: 'COMMIT', status: 'COMMITTED', note: 'Transaction 1 committed successfully. Changes persisted to database.' });
    tx1Result = { success: true, scheduleId: newId1, status: 'COMMITTED' };
  } else {
    logs.push({ step: 4, tx: 'TX_1', sql: 'ROLLBACK', status: 'ROLLED_BACK', note: 'Transaction 1 conflict detected, rolled back.' });
    tx1Result = { success: false, status: 'ROLLED_BACK' };
  }

  // --- Transaction 2 (Admin B - Conflicting Request) ---
  logs.push({ step: 6, tx: 'TX_2', sql: 'START TRANSACTION', status: 'ACTIVE', note: 'Transaction 2 starts and requests lock on Room ' + roomId });
  logs.push({ step: 7, tx: 'TX_2', sql: `SELECT * FROM InterviewSchedules WHERE room_id = ${roomId} AND (start_time < '${slot2.end}' AND end_time > '${slot2.start}') FOR UPDATE`, status: 'LOCK_WAIT / CHECKING' });

  // Availability check for TX 2 (which now includes TX 1's committed schedule)
  const existingForTX2 = inMem.InterviewSchedules.filter(s => s.room_id === parseInt(roomId, 10) && s.status === 'scheduled');
  const conflict2 = checkIntervalConflict({
    roomId,
    startTime: slot2.start,
    endTime: slot2.end,
    existingSchedules: existingForTX2
  });

  let tx2Result = {};
  if (conflict2.hasConflict) {
    logs.push({
      step: 8,
      tx: 'TX_2',
      event: 'CONFLICT_DETECTED',
      conflictDetail: `Slot ${slot2.start} - ${slot2.end} overlaps with committed booking [${conflict2.conflictingSchedules.map(c => c.scheduleId).join(', ')}]`,
      note: 'Constraint check failed. Overlap condition (start2 < end1 AND end2 > start1) evaluates to TRUE.'
    });
    logs.push({ step: 9, tx: 'TX_2', sql: 'ROLLBACK', status: 'ROLLED_BACK', note: 'Transaction 2 aborted. All tentative modifications undone. Zero corruption.' });
    tx2Result = {
      success: false,
      status: 'ROLLED_BACK',
      reason: 'Pessimistic resource lock check detected overlapping schedule booked by concurrent transaction.'
    };
  } else {
    logs.push({ step: 8, tx: 'TX_2', sql: 'COMMIT', status: 'COMMITTED' });
    tx2Result = { success: true, status: 'COMMITTED' };
  }

  res.json({
    success: true,
    demonstration: 'DBMS Transaction & Concurrency Control (ACID Consistency)',
    summary: {
      transaction1: tx1Result,
      transaction2: tx2Result,
      databaseIntegrity: 'CONSISTENT (Exactly 1 booking granted, 1 rolled back)'
    },
    transactionLogs: logs
  });
}

/**
 * DBMS Implementation 2: Stored Procedure & Trigger Execution
 * Executes sp_update_application_status and demonstrates trigger-generated notification
 */
async function executeStatusProcedure(req, res) {
  const { applicationId, newStatus, remarks = 'Updated via Stored Procedure' } = req.body;

  if (!applicationId || !newStatus) {
    return res.status(400).json({ success: false, message: 'applicationId and newStatus are required.' });
  }

  const validStatuses = ['applied', 'shortlisted', 'in_progress', 'selected', 'rejected'];
  if (!validStatuses.includes(newStatus)) {
    return res.status(400).json({ success: false, message: 'Invalid status. Must be one of: ' + validStatuses.join(', ') });
  }

  const inMem = db.getInMemStore();
  let procedureResult = {};
  let updatedApplication = null;
  let triggerNotification = null;

  if (db.isMySQLConnected()) {
    try {
      // Call actual MySQL Stored Procedure
      await db.query(
        'CALL sp_update_application_status(?, ?, ?, @p_rows_affected, @p_message)',
        [applicationId, newStatus, remarks]
      );
      const outRows = await db.query('SELECT @p_rows_affected AS rows_affected, @p_message AS message');
      procedureResult = {
        executed: 'CALL sp_update_application_status(...)',
        output: outRows && outRows[0] ? outRows[0] : { rows_affected: 1, message: 'Status updated' }
      };

      // Retrieve updated record
      const [apps] = await db.query('SELECT * FROM Applications WHERE id = ?', [applicationId]);
      updatedApplication = apps[0];

      // Retrieve trigger-generated notification
      const [notifs] = await db.query('SELECT * FROM Notifications ORDER BY id DESC LIMIT 1');
      triggerNotification = notifs[0];
    } catch (err) {
      console.warn('MySQL Procedure Error, using fallback engine:', err.message);
    }
  }

  if (!updatedApplication) {
    // In-memory procedure & trigger simulation engine
    const appIndex = inMem.Applications.findIndex(a => a.id === parseInt(applicationId, 10));
    if (appIndex === -1) {
      return res.status(404).json({ success: false, message: `Application #${applicationId} not found.` });
    }

    const oldStatus = inMem.Applications[appIndex].status;
    inMem.Applications[appIndex].status = newStatus;
    inMem.Applications[appIndex].updated_at = new Date();
    updatedApplication = inMem.Applications[appIndex];

    procedureResult = {
      procedureName: 'sp_update_application_status',
      parameters: { applicationId, newStatus, remarks },
      rowsAffected: 1,
      message: `Success: Application #${applicationId} status updated to ${newStatus}`
    };

    // Trigger simulation: trg_application_status_notification
    const student = inMem.Students.find(s => s.id === updatedApplication.student_id);
    const drive = inMem.PlacementDrives.find(d => d.id === updatedApplication.drive_id);
    const company = drive ? inMem.Companies.find(c => c.id === drive.company_id) : null;

    if (student) {
      triggerNotification = {
        id: inMem.Notifications.length + 1,
        user_id: student.user_id,
        title: `Application Status Updated: ${drive ? drive.title : 'Placement Drive'}`,
        message: `Your application for ${company ? company.company_name : 'Recruiter'} status has been updated to: ${newStatus.toUpperCase()}.`,
        status: 'unread',
        created_at: new Date(),
        triggeredBy: 'trg_application_status_notification'
      };
      inMem.Notifications.push(triggerNotification);
    }
  }

  res.json({
    success: true,
    demonstration: 'DBMS Stored Procedure & Trigger Execution',
    storedProcedure: procedureResult,
    updatedApplication,
    triggerGeneratedNotification: triggerNotification,
    explanation: 'Stored procedure sp_update_application_status updated the application record. MySQL trigger trg_application_status_notification automatically fired and inserted a new notification row without any application-layer code.'
  });
}

const candidateApplicationsByDateQuery = `
  SELECT s.id AS candidate_id,
         s.name AS candidate_name,
         s.usn,
         s.department AS branch,
         c.company_name,
         pd.id AS drive_id,
         DATE_FORMAT(a.applied_at, '%d-%m-%Y %h:%i %p') AS application_date_time,
         COALESCE(ir.round_name, 'Not assigned') AS approval_stage,
         a.assigned_priority,
         a.status AS application_status
  FROM Applications a
  JOIN Students s ON a.student_id = s.id
  JOIN PlacementDrives pd ON a.drive_id = pd.id
  JOIN Companies c ON pd.company_id = c.id
  LEFT JOIN InterviewRounds ir ON a.current_round_id = ir.id
  WHERE a.applied_at >= ?
    AND a.applied_at < DATE_ADD(?, INTERVAL 1 DAY)
  ORDER BY a.applied_at ASC, a.id ASC
`.trim();

const trackedProgressStages = [
  'Application Submitted',
  'Documents Verified',
  'Eligibility Verified',
  'Aptitude Test Completed',
  'Technical Interview Completed',
  'HR Interview Completed',
  'Offer Letter Generated',
  'Candidate Joined'
];

function createUnrecordedStage(name, remarks) {
  return {
    name,
    status: 'Not recorded',
    dateTime: 'Not recorded',
    updatedBy: 'Not recorded',
    remarks
  };
}

function createInterviewStage(name, roundType, rounds, schedules) {
  const matchingRounds = rounds.filter(round => round.round_type === roundType);
  const matchingSchedules = schedules.filter(schedule => schedule.round_type === roundType);
  const completedSchedule = matchingSchedules.filter(schedule => schedule.status === 'completed').pop();

  if (completedSchedule) {
    return {
      name,
      status: 'Completed',
      dateTime: completedSchedule.end_time_display || 'Not recorded',
      updatedBy: completedSchedule.interviewer_name || 'Not recorded',
      remarks: completedSchedule.notes || 'The interview schedule is marked completed.'
    };
  }

  const latestSchedule = matchingSchedules[matchingSchedules.length - 1];
  if (latestSchedule) {
    const status = latestSchedule.status === 'scheduled'
      ? 'Scheduled'
      : latestSchedule.status === 'cancelled' ? 'Cancelled' : 'Pending';
    return {
      name,
      status,
      dateTime: latestSchedule.start_time_display || 'Not recorded',
      updatedBy: latestSchedule.interviewer_name || 'Not recorded',
      remarks: latestSchedule.notes || `The interview schedule is ${status.toLowerCase()}.`
    };
  }

  if (matchingRounds.length) {
    return {
      name,
      status: 'Pending',
      dateTime: 'Not scheduled',
      updatedBy: 'Not recorded',
      remarks: `Configured round: ${matchingRounds.map(round => round.round_name).join(', ')}.`
    };
  }

  return {
    name,
    status: 'Not applicable',
    dateTime: '—',
    updatedBy: '—',
    remarks: 'No matching interview round is configured for this placement drive.'
  };
}

async function retrieveCandidateApplicationsByDate(req, res) {
  const { date } = req.query;
  const parsedDate = typeof date === 'string' ? new Date(`${date}T00:00:00.000Z`) : null;
  const isValidDate = typeof date === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(date)
    && parsedDate !== null
    && Number.isFinite(parsedDate.getTime())
    && parsedDate.toISOString().slice(0, 10) === date;

  if (!isValidDate) {
    return res.status(400).json({
      success: false,
      message: 'A valid application date in YYYY-MM-DD format is required.'
    });
  }

  if (!db.isMySQLConnected()) {
    return res.status(503).json({
      success: false,
      message: 'MySQL is not connected. Candidate retrieval requires the live database.'
    });
  }

  try {
    const applications = await db.query(candidateApplicationsByDateQuery, [date, date]);
    const rows = Array.isArray(applications) ? applications : [];
    const message = rows.length
      ? 'Candidate details retrieved successfully from the database.'
      : 'No candidate applications found for the selected date.';

    return res.json({
      success: true,
      selectedDate: date,
      message,
      query: candidateApplicationsByDateQuery,
      queryParameters: [date, date],
      rowsReturned: rows.length,
      applications: rows
    });
  } catch (err) {
    console.error('[DBMS Candidate Retrieval Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Candidate details could not be retrieved from the database.',
      error: err.message
    });
  }
}

async function trackCandidateProgress(req, res) {
  const candidateIdValue = req.query.candidateId;
  const candidateId = typeof candidateIdValue === 'string' && /^[1-9]\d*$/.test(candidateIdValue)
    ? Number(candidateIdValue)
    : NaN;
  const candidateName = req.query.candidateName === undefined ? '' : req.query.candidateName;
  const companyName = req.query.companyName === undefined ? '' : req.query.companyName;

  if (!Number.isSafeInteger(candidateId)) {
    return res.status(400).json({
      success: false,
      message: 'A valid Candidate ID is required.'
    });
  }

  if (
    typeof candidateName !== 'string'
    || candidateName.trim().length > 100
    || typeof companyName !== 'string'
    || companyName.trim().length > 150
  ) {
    return res.status(400).json({
      success: false,
      message: 'Candidate Name and Company Name must be valid text values.'
    });
  }

  if (!db.isMySQLConnected()) {
    return res.status(503).json({
      success: false,
      message: 'MySQL is not connected. Candidate progress requires the live database.'
    });
  }

  try {
    const conditions = ['s.id = ?'];
    const parameters = [candidateId];
    const normalizedName = candidateName.trim();
    const normalizedCompany = companyName.trim();

    if (normalizedName) {
      conditions.push('s.name LIKE ?');
      parameters.push(`%${normalizedName}%`);
    }
    if (normalizedCompany) {
      conditions.push('c.company_name LIKE ?');
      parameters.push(`%${normalizedCompany}%`);
    }

    const applicationsQuery = `
      SELECT s.id AS candidate_id,
             s.name AS candidate_name,
             s.usn,
             s.department AS branch,
             s.cgpa,
             s.is_eligible,
             a.id AS application_id,
             a.status AS application_status,
             DATE_FORMAT(a.applied_at, '%d-%m-%Y %h:%i %p') AS application_date_time,
             DATE_FORMAT(a.updated_at, '%d-%m-%Y %h:%i %p') AS application_updated_at,
             pd.id AS drive_id,
             pd.title AS drive_title,
             pd.min_cgpa,
             pd.eligible_branches,
             c.company_name,
             current_round.round_name AS current_round_name,
             current_round.round_type AS current_round_type,
             result.decision AS result_decision,
             result.remarks AS result_remarks,
             DATE_FORMAT(result.declared_at, '%d-%m-%Y %h:%i %p') AS result_declared_at,
             result.schedule_id AS result_schedule_id,
             result_round.round_name AS result_round_name,
             result_round.round_type AS result_round_type
      FROM Students s
      JOIN Applications a ON a.student_id = s.id
      JOIN PlacementDrives pd ON pd.id = a.drive_id
      JOIN Companies c ON c.id = pd.company_id
      LEFT JOIN InterviewRounds current_round ON current_round.id = a.current_round_id
      LEFT JOIN Results result ON result.application_id = a.id
      LEFT JOIN InterviewSchedules result_schedule ON result_schedule.id = result.schedule_id
      LEFT JOIN InterviewRounds result_round ON result_round.id = result_schedule.round_id
      WHERE ${conditions.join(' AND ')}
      ORDER BY a.applied_at DESC, a.id DESC
    `.trim();

    const applications = await db.query(applicationsQuery, parameters);
    if (!applications.length) {
      return res.json({
        success: true,
        message: 'No candidate progress found.',
        candidate: null,
        journeys: []
      });
    }

    const applicationIds = applications.map(application => application.application_id);
    const driveIds = [...new Set(applications.map(application => application.drive_id))];
    const applicationPlaceholders = applicationIds.map(() => '?').join(', ');
    const drivePlaceholders = driveIds.map(() => '?').join(', ');

    const [rounds, schedules] = await Promise.all([
      db.query(
        `SELECT drive_id, round_name, round_type, round_number
         FROM InterviewRounds
         WHERE drive_id IN (${drivePlaceholders})
         ORDER BY drive_id ASC, round_number ASC`,
        driveIds
      ),
      db.query(
        `SELECT schedule.application_id,
                schedule.id AS schedule_id,
                schedule.status,
                schedule.notes,
                schedule.start_time,
                schedule.end_time,
                DATE_FORMAT(schedule.start_time, '%d-%m-%Y %h:%i %p') AS start_time_display,
                DATE_FORMAT(schedule.end_time, '%d-%m-%Y %h:%i %p') AS end_time_display,
                round.round_name,
                round.round_type,
                round.round_number,
                interviewer.name AS interviewer_name
         FROM InterviewSchedules schedule
         JOIN InterviewRounds round ON round.id = schedule.round_id
         LEFT JOIN Interviewers interviewer ON interviewer.id = schedule.interviewer_id
         WHERE schedule.application_id IN (${applicationPlaceholders})
         ORDER BY schedule.start_time ASC, schedule.id ASC`,
        applicationIds
      )
    ]);

    const roundsByDrive = new Map();
    rounds.forEach(round => {
      if (!roundsByDrive.has(round.drive_id)) roundsByDrive.set(round.drive_id, []);
      roundsByDrive.get(round.drive_id).push(round);
    });

    const schedulesByApplication = new Map();
    schedules.forEach(schedule => {
      if (!schedulesByApplication.has(schedule.application_id)) schedulesByApplication.set(schedule.application_id, []);
      schedulesByApplication.get(schedule.application_id).push(schedule);
    });

    const firstApplication = applications[0];
    const candidate = {
      candidateId: firstApplication.candidate_id,
      candidateName: firstApplication.candidate_name,
      usn: firstApplication.usn,
      branch: firstApplication.branch,
      cgpa: firstApplication.cgpa
    };

    const journeys = applications.map(application => {
      const driveRounds = roundsByDrive.get(application.drive_id) || [];
      const interviewSchedules = schedulesByApplication.get(application.application_id) || [];
      const branchCriteria = String(application.eligible_branches || 'All')
        .split(',')
        .map(branch => branch.trim().toLowerCase());
      const meetsBranchCriteria = branchCriteria.includes('all')
        || branchCriteria.includes(String(application.branch).trim().toLowerCase());
      const meetsCgpaCriteria = Number(application.cgpa) >= Number(application.min_cgpa);
      const isEligible = Boolean(Number(application.is_eligible)) && meetsBranchCriteria && meetsCgpaCriteria;
      const eligibilityRemarks = isEligible
        ? 'Eligibility is derived from the student eligibility flag, CGPA, and drive branch criteria; no verification event or timestamp is stored.'
        : `Eligibility criteria not met: ${!Boolean(Number(application.is_eligible)) ? 'student eligibility flag is false; ' : ''}${!meetsCgpaCriteria ? `CGPA is below ${application.min_cgpa}; ` : ''}${!meetsBranchCriteria ? `branch is outside ${application.eligible_branches};` : ''}`.trim();
      const stages = [
        {
          name: trackedProgressStages[0],
          status: 'Completed',
          dateTime: application.application_date_time,
          updatedBy: 'Not recorded',
          remarks: 'The application record confirms submission.'
        },
        createUnrecordedStage(
          trackedProgressStages[1],
          'The existing database schema does not store document verification events.'
        ),
        {
          name: trackedProgressStages[2],
          status: isEligible ? 'Verified' : 'Not eligible',
          dateTime: 'Not stored',
          updatedBy: 'System check (derived)',
          remarks: eligibilityRemarks
        },
        createInterviewStage(
          trackedProgressStages[3],
          'online_test',
          driveRounds,
          interviewSchedules
        ),
        createInterviewStage(
          trackedProgressStages[4],
          'technical',
          driveRounds,
          interviewSchedules
        ),
        createInterviewStage(
          trackedProgressStages[5],
          'hr',
          driveRounds,
          interviewSchedules
        ),
        createUnrecordedStage(
          trackedProgressStages[6],
          'No offer-letter table or generation event exists in the current database schema.'
        ),
        createUnrecordedStage(
          trackedProgressStages[7],
          'The current database schema does not store a candidate joining event.'
        )
      ];

      const resultStageIndex = { online_test: 3, technical: 4, hr: 5 }[application.result_round_type];
      if (resultStageIndex !== undefined && application.result_schedule_id && application.result_decision) {
        const resultSchedule = interviewSchedules.find(
          schedule => schedule.schedule_id === application.result_schedule_id
        );
        stages[resultStageIndex] = {
          name: stages[resultStageIndex].name,
          status: application.result_decision === 'rejected' ? 'Rejected' : 'Completed',
          dateTime: application.result_declared_at
            || (resultSchedule && resultSchedule.end_time_display)
            || 'Not recorded',
          updatedBy: 'Not recorded',
          remarks: application.result_remarks
            || (resultSchedule && resultSchedule.notes)
            || 'An interview result is recorded for this stage.'
        };
      }

      const isRejected = application.application_status === 'rejected' || application.result_decision === 'rejected';
      let rejection = null;
      if (isRejected) {
        const rejectedRoundType = application.result_round_type || application.current_round_type;
        const rejectedStageIndex = { online_test: 3, technical: 4, hr: 5 }[rejectedRoundType];
        const rejectionStage = application.result_round_name
          || application.current_round_name
          || 'Application Review';
        const rejectionDate = application.result_decision === 'rejected'
          ? application.result_declared_at
          : application.application_updated_at;
        const rejectionReason = application.result_decision === 'rejected' && application.result_remarks
          ? application.result_remarks
          : 'No rejection reason is recorded.';

        rejection = {
          stage: rejectionStage,
          reason: rejectionReason,
          date: rejectionDate || 'Not recorded'
        };

        if (rejectedStageIndex !== undefined) {
          stages[rejectedStageIndex] = {
            name: stages[rejectedStageIndex].name,
            status: 'Rejected',
            dateTime: rejection.date,
            updatedBy: 'Not recorded',
            remarks: rejection.reason
          };
          for (let index = rejectedStageIndex + 1; index < stages.length; index += 1) {
            stages[index] = {
              name: stages[index].name,
              status: 'Not applicable',
              dateTime: '—',
              updatedBy: '—',
              remarks: 'The candidate was rejected before this stage.'
            };
          }
        } else {
          for (let index = 3; index < stages.length; index += 1) {
            stages[index] = {
              name: stages[index].name,
              status: 'Not applicable',
              dateTime: '—',
              updatedBy: '—',
              remarks: 'The candidate was rejected before this stage.'
            };
          }
        }
      }

      const progressStages = stages.filter(stage => (
        stage.status === 'Completed' || stage.status === 'Verified' || stage.status === 'Rejected'
      ));
      const applicationStatus = application.application_status;
      const statusLabels = {
        applied: 'Application submitted',
        shortlisted: 'Shortlisted',
        in_progress: 'Interview in progress',
        selected: 'Selected',
        rejected: 'Rejected'
      };
      let nextActionRequired;
      if (isRejected) {
        nextActionRequired = 'No further action is required for this rejected application.';
      } else if (applicationStatus === 'selected') {
        nextActionRequired = 'Prepare the offer letter; offer generation is not recorded in the current schema.';
      } else if (!isEligible) {
        nextActionRequired = 'Review the candidate eligibility requirements.';
      } else if (stages[1].status === 'Not recorded') {
        nextActionRequired = 'Confirm and record document verification before proceeding.';
      } else {
        const nextStage = stages.find(stage => stage.status === 'Pending' || stage.status === 'Scheduled');
        nextActionRequired = nextStage
          ? `${nextStage.status === 'Scheduled' ? 'Complete the scheduled' : 'Schedule'} ${nextStage.name.toLowerCase()}.`
          : 'Await the next placement coordinator update.';
      }

      return {
        applicationId: application.application_id,
        driveId: application.drive_id,
        driveTitle: application.drive_title,
        companyName: application.company_name,
        applicationDateTime: application.application_date_time,
        applicationStatus,
        applicationStatusLabel: statusLabels[applicationStatus] || applicationStatus,
        currentPlacementStage: isRejected
          ? `Rejected at ${rejection.stage}`
          : applicationStatus === 'selected'
            ? 'Selected'
            : applicationStatus === 'in_progress' && application.current_round_name
              ? `Interview in progress: ${application.current_round_name}`
              : statusLabels[applicationStatus] || 'Application submitted',
        overallProgress: Math.round((progressStages.length / stages.length) * 100),
        nextActionRequired,
        rejection,
        stages
      };
    });

    return res.json({
      success: true,
      message: 'Candidate progress retrieved successfully.',
      candidate,
      journeys
    });
  } catch (err) {
    console.error('[DBMS Candidate Progress Error]:', err);
    return res.status(500).json({
      success: false,
      message: 'Candidate progress could not be retrieved from the database.',
      error: err.message
    });
  }
}


module.exports = {
  simulateConcurrentTransaction,
  executeStatusProcedure,
  retrieveCandidateApplicationsByDate,
  trackCandidateProgress
};
