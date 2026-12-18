const express = require('express');
const router = express.Router();
const { checkIntervalConflict } = require('../../engines/engine-2-dsa/interval-overlap/intervalDetection');
const { allocateRoomsGreedy } = require('../../engines/engine-2-dsa/greedy-room-allocation/greedyRoomAllocation');
const { mergeSortCandidates } = require('../../engines/engine-2-dsa/merge-sort/mergeSortCandidates');
const { binarySearchByUsn } = require('../../engines/engine-2-dsa/binary-search/binarySearchStudent');
const { bfsBroadcastNotifications } = require('../../engines/engine-2-dsa/bfs-broadcast/bfsNotificationBroadcast');
const { broadcastDriveNotificationsBFS } = require('../controllers/notificationController');
const db = require('../config/db');

// Implementation 1: Interval Overlap Detection Endpoint
router.post('/check-conflict', async (req, res) => {
  try {
    const { roomId, interviewerId, startTime, endTime, customSchedules } = req.body;

    if (!startTime || !endTime) {
      return res.status(400).json({
        success: false,
        message: 'Missing required parameters: startTime and endTime are mandatory.'
      });
    }

    // Use custom schedules if provided, or fetch active schedules from database
    let schedules = customSchedules;
    if (!schedules || !Array.isArray(schedules) || schedules.length === 0) {
      schedules = await db.query('SELECT * FROM InterviewSchedules WHERE status = "scheduled"');
      if (!schedules || schedules.length === 0) {
        schedules = db.getInMemStore().InterviewSchedules;
      }
    }

    const result = checkIntervalConflict({
      roomId,
      interviewerId,
      startTime,
      endTime,
      existingSchedules: schedules
    });

    res.json({
      success: true,
      data: result
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Interval Detection Error: ' + err.message
    });
  }
});

// Implementation 2: Greedy Room Allocation Endpoint
router.post('/allocate-rooms', (req, res) => {
  try {
    const { interviews } = req.body;

    if (!interviews || !Array.isArray(interviews) || interviews.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid input: Expected an array of interview schedules [{ id, start, end }].'
      });
    }

    const result = allocateRoomsGreedy(interviews);
    res.json({
      success: true,
      data: result
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Greedy Allocation Error: ' + err.message
    });
  }
});

// Helper: Fetch existing schedules from database for demo UI
router.get('/existing-schedules', async (req, res) => {
  try {
    let schedules = await db.query('SELECT * FROM InterviewSchedules WHERE status = "scheduled"');
    if (!schedules || schedules.length === 0) {
      schedules = db.getInMemStore().InterviewSchedules;
    }
    res.json({ success: true, schedules });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
});

// Implementation 3: Merge Sort Candidates (CGPA desc, Name asc on tie)
async function handleSortCandidates(req, res) {
  try {
    const customCandidates = req.body && Array.isArray(req.body.candidates)
      ? req.body.candidates
      : null;

    let candidates;
    if (customCandidates) {
      candidates = customCandidates;
    } else if (db.isMySQLConnected()) {
      const sql = `
        SELECT s.*, u.email
        FROM Students s
        JOIN Users u ON s.user_id = u.id
        ORDER BY s.id ASC
      `;
      candidates = await db.query(sql);
    } else {
      const inMem = db.getInMemStore();
      candidates = inMem.Students.map(s => {
        const user = inMem.Users.find(u => u.id === s.user_id);
        return { ...s, email: user ? user.email : '' };
      });
    }

    const result = mergeSortCandidates(candidates || []);
    res.json({
      success: true,
      ...result,
      candidates: result.sortedCandidates
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'Merge Sort Error: ' + err.message
    });
  }
}

router.get('/sort-candidates', handleSortCandidates);
router.post('/sort-candidates', handleSortCandidates);

// Implementation 4: Binary Search Student by USN
async function fetchStudentApplications(studentId) {
  if (db.isMySQLConnected()) {
    const sql = `
      SELECT a.id AS application_id,
             a.drive_id,
             a.status,
             a.applied_at,
             pd.title AS drive_title,
             pd.job_role,
             c.company_name,
             COALESCE(ir.round_name, 'Not assigned') AS approval_stage
      FROM Applications a
      JOIN PlacementDrives pd ON a.drive_id = pd.id
      JOIN Companies c ON pd.company_id = c.id
      LEFT JOIN InterviewRounds ir ON a.current_round_id = ir.id
      WHERE a.student_id = ?
      ORDER BY a.applied_at DESC, a.id DESC
    `;
    const rows = await db.query(sql, [studentId]);
    return Array.isArray(rows) ? rows : [];
  }

  const inMem = db.getInMemStore();
  return inMem.Applications
    .filter(a => a.student_id === studentId)
    .map(a => {
      const drive = inMem.PlacementDrives.find(d => d.id === a.drive_id) || {};
      const company = inMem.Companies.find(c => c.id === drive.company_id) || {};
      const round = inMem.InterviewRounds.find(r => r.id === a.current_round_id) || {};
      return {
        application_id: a.id,
        drive_id: a.drive_id,
        status: a.status,
        applied_at: a.applied_at,
        drive_title: drive.title || 'Unknown Drive',
        job_role: drive.job_role || '-',
        company_name: company.company_name || 'Unknown Company',
        approval_stage: round.round_name || 'Not assigned'
      };
    });
}

async function handleSearchStudentByUsn(req, res) {
  try {
    const targetUsn = (req.query && req.query.usn) || (req.body && req.body.usn) || '';
    if (!String(targetUsn).trim()) {
      return res.status(400).json({
        success: false,
        found: false,
        message: 'USN query parameter is required.'
      });
    }

    const customStudents = req.body && Array.isArray(req.body.students)
      ? req.body.students
      : null;

    let students;
    if (customStudents) {
      students = customStudents;
    } else if (db.isMySQLConnected()) {
      const sql = `
        SELECT s.*, u.email
        FROM Students s
        JOIN Users u ON s.user_id = u.id
        ORDER BY s.id ASC
      `;
      students = await db.query(sql);
    } else {
      const inMem = db.getInMemStore();
      students = inMem.Students.map(s => {
        const user = inMem.Users.find(u => u.id === s.user_id);
        return { ...s, email: user ? user.email : '' };
      });
    }

    const result = binarySearchByUsn(students || [], targetUsn);
    if (!result.found) {
      return res.status(404).json({
        success: false,
        ...result
      });
    }

    const matched = result.student;
    const applications = matched.id && !customStudents
      ? await fetchStudentApplications(matched.id)
      : (Array.isArray(matched.applications) ? matched.applications : []);

    const appliedCompanies = applications.map(app => ({
      applicationId: app.application_id,
      companyName: app.company_name,
      driveTitle: app.drive_title,
      jobRole: app.job_role,
      approvalStage: app.approval_stage,
      status: app.status
    }));

    const applicationStatusSummary = appliedCompanies.length > 0
      ? appliedCompanies.map(app => `${app.companyName} (${app.status})`).join(', ')
      : 'No applications submitted';

    res.json({
      success: true,
      ...result,
      student: {
        id: matched.id,
        usn: matched.usn,
        name: matched.name,
        branch: matched.department || matched.branch || '-',
        department: matched.department || matched.branch || '-',
        cgpa: matched.cgpa,
        graduation_year: matched.graduation_year,
        email: matched.email || '-',
        phone: matched.phone || '-',
        resume_url: matched.resume_url || null,
        is_eligible: matched.is_eligible,
        skills: matched.skills || 'Not recorded in schema',
        appliedCompanies,
        applicationStatus: applicationStatusSummary
      }
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      found: false,
      message: 'Binary Search Error: ' + err.message
    });
  }
}

router.get('/search-student', handleSearchStudentByUsn);
router.post('/search-student', handleSearchStudentByUsn);

// Implementation 5: BFS Placement Drive Notification Broadcast
async function handleBfsBroadcast(req, res) {
  try {
    const driveIdParam = (req.query && req.query.driveId) || (req.body && req.body.driveId);
    const dispatch = Boolean(req.body && req.body.dispatch);
    let drive = req.body && req.body.drive ? req.body.drive : null;
    let companyName = (req.body && req.body.companyName) || 'Recruiting Partner';

    if (!drive && driveIdParam) {
      const driveId = parseInt(driveIdParam, 10);
      if (isNaN(driveId)) {
        return res.status(400).json({ success: false, message: 'Invalid driveId parameter.' });
      }
      if (db.isMySQLConnected()) {
        const rows = await db.query(
          `SELECT pd.*, c.company_name
           FROM PlacementDrives pd
           JOIN Companies c ON pd.company_id = c.id
           WHERE pd.id = ?`,
          [driveId]
        );
        if (!rows || rows.length === 0) {
          return res.status(404).json({ success: false, message: 'Placement drive not found.' });
        }
        drive = rows[0];
        companyName = rows[0].company_name || companyName;
      } else {
        const inMem = db.getInMemStore();
        const foundDrive = inMem.PlacementDrives.find(d => d.id === driveId);
        if (!foundDrive) {
          return res.status(404).json({ success: false, message: 'Placement drive not found.' });
        }
        const comp = inMem.Companies.find(c => c.id === foundDrive.company_id);
        drive = foundDrive;
        companyName = comp ? comp.company_name : companyName;
      }
    }

    if (!drive) {
      return res.status(400).json({
        success: false,
        message: 'Provide either driveId or a drive object { title, job_role, min_cgpa, eligible_branches, drive_date }.'
      });
    }

    if (dispatch) {
      const broadcastRes = await broadcastDriveNotificationsBFS(drive, companyName);
      return res.json({
        success: true,
        dispatched: true,
        ...broadcastRes
      });
    }

    let students;
    if (req.body && Array.isArray(req.body.students)) {
      students = req.body.students;
    } else if (db.isMySQLConnected()) {
      students = await db.query('SELECT * FROM Students ORDER BY department ASC, id ASC');
    } else {
      students = db.getInMemStore().Students;
    }

    const result = bfsBroadcastNotifications(drive, students || []);
    res.json({
      success: true,
      dispatched: false,
      ...result
    });
  } catch (err) {
    res.status(500).json({
      success: false,
      message: 'BFS Broadcast Error: ' + err.message
    });
  }
}

router.get('/bfs-broadcast', handleBfsBroadcast);
router.post('/bfs-broadcast', handleBfsBroadcast);

module.exports = router;
