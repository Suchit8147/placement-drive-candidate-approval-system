/**
 * DSA Engine - Implementation 3: Merge Sort for Candidate Merit Ranking
 * Purpose: Sorts candidate records by CGPA in descending order; ties in CGPA
 *          are broken alphabetically by candidate name (ascending, case-insensitive).
 * Time Complexity: O(n log n) in best, average, and worst cases.
 * Space Complexity: O(n) auxiliary space for temporary left/right merge subarrays.
 */

function compareCandidates(a, b) {
  const cgpaA = Number(a && a.cgpa !== undefined ? a.cgpa : 0);
  const cgpaB = Number(b && b.cgpa !== undefined ? b.cgpa : 0);

  if (cgpaA !== cgpaB) {
    return cgpaB - cgpaA; // Descending CGPA
  }

  const nameA = String((a && a.name) || '').trim();
  const nameB = String((b && b.name) || '').trim();
  const cmp = nameA.toLowerCase().localeCompare(nameB.toLowerCase());
  if (cmp !== 0) {
    return cmp; // Alphabetical ascending by name
  }
  return nameA.localeCompare(nameB);
}

function merge(left, right) {
  const result = [];
  let i = 0;
  let j = 0;

  while (i < left.length && j < right.length) {
    if (compareCandidates(left[i], right[j]) <= 0) {
      result.push(left[i]);
      i += 1;
    } else {
      result.push(right[j]);
      j += 1;
    }
  }

  while (i < left.length) {
    result.push(left[i]);
    i += 1;
  }

  while (j < right.length) {
    result.push(right[j]);
    j += 1;
  }

  return result;
}

function mergeSort(arr) {
  if (arr.length <= 1) {
    return arr.slice();
  }

  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid));
  const right = mergeSort(arr.slice(mid));

  return merge(left, right);
}

function mergeSortCandidates(candidates = []) {
  if (!Array.isArray(candidates)) {
    throw new Error('Candidates input must be an array.');
  }

  const sortedCandidates = mergeSort(candidates);
  return {
    algorithm: 'Merge Sort',
    criteria: 'CGPA descending, then Name ascending (alphabetical)',
    timeComplexity: 'O(n log n)',
    spaceComplexity: 'O(n)',
    totalCandidates: sortedCandidates.length,
    sortedCandidates
  };
}

module.exports = {
  mergeSortCandidates,
  compareCandidates
};
