/**
 * DSA Engine - Implementation 4: Binary Search for Student Lookup by USN
 * Purpose: Sorts student records by USN (primary search key) and executes
 *          iterative Binary Search in O(log n) time.
 * Time Complexity: O(log n) for Binary Search (O(n log n) when sorting unsorted records first)
 * Space Complexity: O(1) auxiliary search space (excluding sorted copy)
 */

function normalizeUsn(usn) {
  return String(usn || '').trim().toUpperCase();
}

function sortStudentsByUsn(students = []) {
  if (!Array.isArray(students)) {
    throw new Error('Students input must be an array.');
  }

  return students.slice().sort((a, b) => {
    const usnA = normalizeUsn(a && a.usn);
    const usnB = normalizeUsn(b && b.usn);
    if (usnA < usnB) return -1;
    if (usnA > usnB) return 1;
    return 0;
  });
}

function binarySearchByUsn(students = [], targetUsn = '') {
  const target = normalizeUsn(targetUsn);
  if (!target) {
    throw new Error('A valid USN is required for Binary Search.');
  }

  // Precondition: ensure records are sorted by USN before Binary Search
  const sortedStudents = sortStudentsByUsn(students);

  let low = 0;
  let high = sortedStudents.length - 1;
  let comparisons = 0;
  const steps = [];

  while (low <= high) {
    const mid = Math.floor((low + high) / 2);
    const midStudent = sortedStudents[mid];
    const midUsn = normalizeUsn(midStudent && midStudent.usn);
    comparisons += 1;

    let action;
    if (midUsn === target) {
      action = 'MATCH';
    } else if (midUsn < target) {
      action = 'MOVE_RIGHT (low = mid + 1)';
    } else {
      action = 'MOVE_LEFT (high = mid - 1)';
    }

    steps.push({
      step: comparisons,
      low,
      mid,
      high,
      midUsn,
      action
    });

    if (midUsn === target) {
      return {
        algorithm: 'Binary Search',
        searchKey: 'USN',
        targetUsn: target,
        found: true,
        index: mid,
        totalRecordsSorted: sortedStudents.length,
        comparisons,
        timeComplexity: 'O(log n)',
        spaceComplexity: 'O(1)',
        steps,
        student: midStudent
      };
    }

    if (midUsn < target) {
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }

  return {
    algorithm: 'Binary Search',
    searchKey: 'USN',
    targetUsn: target,
    found: false,
    index: -1,
    totalRecordsSorted: sortedStudents.length,
    comparisons,
    timeComplexity: 'O(log n)',
    spaceComplexity: 'O(1)',
    steps,
    student: null,
    message: 'Student Not Found'
  };
}

module.exports = {
  normalizeUsn,
  sortStudentsByUsn,
  binarySearchByUsn
};
