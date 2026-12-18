const express = require('express');
const router = express.Router();
const dbmsController = require('../controllers/dbmsController');
const dbmsAcidController = require('../controllers/dbmsAcidController');
const dbmsStoredProcController = require('../controllers/dbmsStoredProcController');

// Implementation 1: Transactions and Rollback Demo
router.post('/transaction-demo', dbmsController.simulateConcurrentTransaction);

// Implementation 2: Stored Procedure & Trigger Execution
router.post('/execute-procedure', dbmsController.executeStatusProcedure);
router.get('/applications-by-date', dbmsController.retrieveCandidateApplicationsByDate);
router.get('/candidate-progress', dbmsController.trackCandidateProgress);


// Implementation 3: ACID Properties (Atomicity, Consistency, Isolation, Durability)
router.post('/acid/atomicity', dbmsAcidController.executeAtomicityTransaction);
router.post('/acid/consistency', dbmsAcidController.testConsistencyConstraints);
router.get('/acid/constraints', dbmsAcidController.getDatabaseConstraints);
router.post('/acid/isolation', dbmsAcidController.testIsolationConcurrentOfficers);
router.get('/acid/durability', dbmsAcidController.getDurabilityReport);
router.post('/acid/durability/verify', dbmsAcidController.verifyDurabilityPersistence);

// Implementation 4: Stored Procedures
router.get('/procedures', dbmsStoredProcController.listStoredProcedures);
router.post('/procedures/approve', dbmsStoredProcController.approveCandidateViaProcedure);
router.post('/procedures/status', dbmsStoredProcController.updateStatusViaProcedure);
router.post('/procedures/schedule', dbmsStoredProcController.scheduleInterviewViaProcedure);
router.post('/procedures/result', dbmsStoredProcController.recordResultViaProcedure);
router.post('/procedures/final-selection', dbmsStoredProcController.markFinalSelectionViaProcedure);



module.exports = router;
