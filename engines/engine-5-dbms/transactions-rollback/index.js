/**
 * Engine 4: DBMS — Transactions and Rollback
 * References the concurrent transaction & rollback simulation handler in dbmsController.
 * Note: simulateConcurrentTransaction currently runs as an in-memory simulation
 * logging SQL transaction steps (START TRANSACTION, FOR UPDATE, COMMIT, ROLLBACK).
 */
const { simulateConcurrentTransaction } = require('../../../backend/controllers/dbmsController');

module.exports = {
  simulateConcurrentTransaction
};
