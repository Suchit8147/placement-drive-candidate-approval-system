# Engine 5: DBMS — Database Management Systems

## Purpose and Responsibilities
Demonstrates ACID concurrency control, rollback behavior, stored procedures, and automatic database triggers over the `placement_management` relational schema.

## Implementations (2 / 2)

### 1. Transactions and Rollback *(In-Memory Simulation)*
- **Sources:**
  - `backend/controllers/dbmsController.js` (`simulateConcurrentTransaction`)
  - `engines/engine-5-dbms/transactions-rollback/index.js`
- **Frontend UI:** `frontend/pages/admin/dbms-transaction.html`
- **Endpoint:** `POST /api/dbms/transaction-demo`
- **Important Note:** This implementation is currently an **in-memory simulation** operating on `db.getInMemStore().InterviewSchedules` and `checkIntervalConflict()`. It logs the equivalent SQL transaction steps (`START TRANSACTION`, `SELECT ... FOR UPDATE`, `INSERT`, `COMMIT`, `ROLLBACK`) to demonstrate how Transaction 1 commits while conflicting Transaction 2 rolls back, rather than executing live MySQL `START TRANSACTION` / `ROLLBACK` statements.
- **Input:** `{ roomId?, interviewerId?, applicationId1?, applicationId2?, slot1?, slot2? }`
- **Output:** `{ success, demonstration, summary: { transaction1, transaction2, databaseIntegrity }, transactionLogs }`

### 2. Triggers and Stored Procedures
- **Sources:**
  - Stored Procedure: `database/procedures/stored_procedure.sql` (`sp_update_application_status`)
  - Trigger: `database/procedures/trigger.sql` (`trg_application_status_notification`)
  - Controller: `backend/controllers/dbmsController.js` (`executeStatusProcedure`)
- **Frontend UI:** `frontend/pages/admin/dbms-procedures.html`
- **Endpoint:** `POST /api/dbms/execute-procedure`
- **Behavior:** When MySQL is connected (`db.isMySQLConnected()`), executes `CALL sp_update_application_status(?, ?, ?, @p_rows_affected, @p_message)` on `Applications`, which fires `AFTER UPDATE` trigger `trg_application_status_notification` to insert an unread row into `Notifications`. When MySQL is offline, seamlessly falls back to an in-memory simulation of the procedure and trigger.
- **Input:** `{ applicationId, newStatus, remarks? }`
- **Output:** `{ success, demonstration, storedProcedure, updatedApplication, triggerGeneratedNotification, explanation }`

## Dependencies
- `backend/config/db.js`, `backend/routes/dbmsRoutes.js`, `engines/engine-2-dsa/interval-overlap/intervalDetection.js`.

## Execution Instructions
- **Setup MySQL Procedures/Triggers:** `npm run setup-db`
- **API Verification:** `node tests/engine-tests/test_all_endpoints.js`
