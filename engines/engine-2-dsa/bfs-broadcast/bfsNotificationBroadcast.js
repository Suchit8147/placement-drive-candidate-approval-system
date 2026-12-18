/**
 * DSA Engine - Implementation 5: Breadth-First Search (BFS) Notification Broadcast
 * Purpose: Models the placement ecosystem as a 3-level directed graph:
 *          Level 0: Placement Cell (root)
 *          Level 1: Eligible Departments
 *          Level 2: Eligible Students in each department
 *          Traverses level-by-level via FIFO Queue so notifications are
 *          dispatched in deterministic BFS order.
 * Time Complexity: O(V + E), where V = 1 + departments + eligible students, E = edges
 * Space Complexity: O(V) for adjacency list, visited set, and BFS queue
 */

function isStudentEligibleForDrive(student, drive) {
  if (!student) return false;

  const isEligibleFlag = student.is_eligible !== undefined ? Boolean(student.is_eligible) : true;
  if (!isEligibleFlag) return false;

  const studentCgpa = Number(student.cgpa !== undefined ? student.cgpa : 0);
  const minCgpa = Number(drive && drive.min_cgpa !== undefined ? drive.min_cgpa : 0);
  if (studentCgpa < minCgpa) return false;

  const branchesRaw = String((drive && drive.eligible_branches) || 'All').trim();
  if (!branchesRaw || branchesRaw.toLowerCase() === 'all') {
    return true;
  }

  const allowedBranches = branchesRaw
    .split(',')
    .map(b => b.trim().toLowerCase())
    .filter(Boolean);

  const studentDept = String(student.department || '').trim().toLowerCase();
  return allowedBranches.includes(studentDept);
}

function buildPlacementGraph(drive, students = []) {
  const root = 'Placement Cell';
  const adjacencyList = { [root]: [] };
  const studentNodeMap = new Map();
  const departmentsSeen = new Set();

  students.forEach(student => {
    if (!isStudentEligibleForDrive(student, drive)) {
      return;
    }

    const deptName = String(student.department || 'General').trim() || 'General';
    if (!departmentsSeen.has(deptName)) {
      departmentsSeen.add(deptName);
      adjacencyList[root].push(deptName);
      adjacencyList[deptName] = [];
    }

    const studentNodeId = `student:${student.id || student.usn || student.name}`;
    adjacencyList[deptName].push(studentNodeId);
    adjacencyList[studentNodeId] = [];
    studentNodeMap.set(studentNodeId, {
      id: student.id,
      user_id: student.user_id,
      usn: student.usn,
      name: student.name,
      department: deptName,
      cgpa: student.cgpa
    });
  });

  return { root, adjacencyList, studentNodeMap };
}

function bfsBroadcastNotifications(drive, students = []) {
  if (!drive || typeof drive !== 'object') {
    throw new Error('Drive details object is required for BFS broadcast.');
  }
  if (!Array.isArray(students)) {
    throw new Error('Students must be provided as an array.');
  }

  const { root, adjacencyList, studentNodeMap } = buildPlacementGraph(drive, students);
  const queue = [{ nodeId: root, level: 0, parent: null }];
  const visited = new Set([root]);

  const levels = {
    level0_placementCell: [],
    level1_departments: [],
    level2_students: []
  };
  const traversalOrder = [];
  const notificationOrder = [];

  let orderCounter = 0;

  while (queue.length > 0) {
    const current = queue.shift();
    orderCounter += 1;

    if (current.level === 0) {
      levels.level0_placementCell.push(current.nodeId);
      traversalOrder.push({
        order: orderCounter,
        level: 0,
        type: 'placement_cell',
        node: current.nodeId,
        parent: null
      });
    } else if (current.level === 1) {
      levels.level1_departments.push(current.nodeId);
      traversalOrder.push({
        order: orderCounter,
        level: 1,
        type: 'department',
        node: current.nodeId,
        parent: current.parent
      });
    } else if (current.level === 2) {
      const studentInfo = studentNodeMap.get(current.nodeId);
      if (studentInfo) {
        levels.level2_students.push(`${studentInfo.name} (${studentInfo.usn})`);
        const deliveryOrder = notificationOrder.length + 1;
        traversalOrder.push({
          order: orderCounter,
          level: 2,
          type: 'student',
          node: `${studentInfo.name} (${studentInfo.usn})`,
          parent: current.parent,
          deliveryOrder
        });
        notificationOrder.push({
          order: deliveryOrder,
          level: 2,
          studentId: studentInfo.id,
          userId: studentInfo.user_id,
          usn: studentInfo.usn,
          name: studentInfo.name,
          department: studentInfo.department,
          cgpa: studentInfo.cgpa
        });
      }
    }

    const neighbors = adjacencyList[current.nodeId] || [];
    for (const neighbor of neighbors) {
      if (!visited.has(neighbor)) {
        visited.add(neighbor);
        queue.push({
          nodeId: neighbor,
          level: current.level + 1,
          parent: current.nodeId
        });
      }
    }
  }

  return {
    algorithm: 'Breadth-First Search (BFS)',
    timeComplexity: 'O(V + E)',
    spaceComplexity: 'O(V)',
    driveTitle: drive.title || 'Placement Drive',
    minCgpa: drive.min_cgpa !== undefined ? Number(drive.min_cgpa) : 0,
    eligibleBranches: drive.eligible_branches || 'All',
    totalDepartmentsVisited: levels.level1_departments.length,
    totalEligibleStudents: notificationOrder.length,
    levels,
    adjacencyList,
    traversalOrder,
    notificationOrder
  };
}

module.exports = {
  isStudentEligibleForDrive,
  buildPlacementGraph,
  bfsBroadcastNotifications
};
