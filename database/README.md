# Database Documentation

## Active Database Configuration
- **Database Name:** `placement_management`
- **Active Schema:** `database/schema/database_schema.sql`
- **Migration / Init Script:** `database/migrations/init_mysql.js` (`npm run setup-db`)
- **Seed Data:** `database/seeds/seed_data.sql`
- **Stored Procedures & Triggers:**
  - `database/procedures/stored_procedure.sql` (`sp_update_application_status`)
  - `database/procedures/trigger.sql` (`trg_application_status_notification`)
- **Archived Legacy Schema:** `database/schema/legacy_schema.sql` *(preserved for reference; defines an older `placement_management_system` lowercase schema not used by the active controllers)*.

## Active Tables (11 Tables in `database_schema.sql`)
1. `Users` — Authentication accounts (`admin`, `student`, `hr`, `interviewer`)
2. `Students` — USN, name, department, CGPA (`CHECK 0.00–10.00`), graduation year, eligibility
3. `Companies` — Partner recruiters linked to `Users`
4. `PlacementDrives` — Job roles, CTC (LPA), `min_cgpa`, eligible branches, drive date, status
5. `InterviewRounds` — Ordered rounds per drive (`online_test`, `technical`, `hr`)
6. `Applications` — Student applications per drive (`applied`, `shortlisted`, `in_progress`, `selected`, `rejected`)
7. `Rooms` — Physical cabins, labs, and halls with capacity and type
8. `Interviewers` — Faculty/panelists linked to `Users`
9. `InterviewSchedules` — Scheduled slots (`room_id`, `interviewer_id`, `start_time`, `end_time`, `status`)
10. `Results` — Scores and selection decisions per application/schedule
11. `Notifications` — User notifications (automatically populated on status change by `trg_application_status_notification`)
