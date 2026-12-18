# Triggers and Stored Procedures (Engine 4: DBMS)

**Status:** Implemented

- **Stored Procedure:** `database/procedures/stored_procedure.sql` (`sp_update_application_status`)
- **Trigger:** `database/procedures/trigger.sql` (`trg_application_status_notification`)
- **Backend Controller:** `backend/controllers/dbmsController.js` (`executeStatusProcedure`, with in-memory fallback when MySQL is offline)
- **API Route:** `POST /api/dbms/execute-procedure`
- **Frontend Page:** `frontend/pages/admin/dbms-procedures.html`
