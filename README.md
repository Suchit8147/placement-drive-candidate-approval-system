# Placement Drive and Candidate Approval Management System

**Theme:** Conflict Resource Allocation  
**Academic Scope:** Five-Engine Architecture (12 Implementations) — Sprint 2 / Gate 3 Review

---

## 1. Project Overview
The **Placement Drive and Candidate Approval Management System** is a full-stack web application built with Node.js, Express, MySQL, and Vanilla HTML/CSS/JavaScript. It manages campus placement drives, student registrations, applications, interview rounds, room/interviewer scheduling, evaluations, and notifications while demonstrating **5 core Computer Science engines** and **12 verified implementations** integrated into one platform.

## 2. Problem Statement
Campus placement drives involve concurrent recruiters, limited interview rooms, overlapping time slots, multi-role approvals (Admin, Student, HR, Interviewer), and strict eligibility rules. Without algorithmic conflict detection and concurrency control, systems suffer from double-booked rooms, lost updates during simultaneous candidate approvals, and resource deadlocks.

## 3. Objectives
- Automate placement drive creation, student eligibility checks (`CGPA >= min_cgpa`), and application lifecycle tracking.
- Prevent spatial and temporal interview scheduling conflicts using interval overlap detection and greedy Min-Heap room allocation.
- Model OS scheduling and concurrency control (FCFS, Priority Scheduling, Binary Semaphore Mutex, Banker's Deadlock Avoidance).
- Enforce input validation and Role-Based Access Control (RBAC) across frontend and backend APIs.
- Demonstrate DBMS stored procedures, triggers, and ACID transaction rollback simulation with seamless in-memory fallback when MySQL is offline.
- Provide requirement traceability (RTM) and an automated verification testing dashboard.

## 4. Technology Stack
- **Frontend:** HTML5, CSS3, Vanilla JavaScript (`frontend/`)
- **Backend:** Node.js, Express.js (`express` ^4.19.2), CORS, dotenv (`backend/`)
- **Authentication & Security:** JWT (`jsonwebtoken` ^9.0.2), `bcryptjs` (^2.4.3), custom RBAC & validation middleware
- **Database:** MySQL 8.x (`mysql2` ^3.9.7, XAMPP compatible) + In-Memory relational fallback store (`backend/config/db.js`)

## 5. Five-Engine Architecture (12 Implementations)

| Engine | Full Name | Implementations |
| :--- | :--- | :--- |
| **Engine 1: OSPP** | Operating Systems Principles and Concurrency | 1. Application Submission Queue — FCFS Scheduling<br>2. Candidate Prioritization & Verification Queue — Priority Scheduling<br>3. Candidate Approval Synchronization — Semaphore Mutex<br>4. Banker's Deadlock Avoidance |
| **Engine 2: DSA** | Data Structures and Algorithms | 5. Interval Overlap Detection<br>6. Greedy Room Allocation (Min-Heap) |
| **Engine 3: Web Technology** | Frontend and API Engineering | 7. Form Validation Demo<br>8. Role-Based Access Control (RBAC) |
| **Engine 4: Software Engineering** | Software Engineering | 9. Requirement Traceability Matrix (RTM)<br>10. Testing Dashboard |
| **Engine 5: DBMS** | Database Management Systems | 11. Transactions and Rollback *(In-Memory Simulation)*<br>12. Triggers and Stored Procedures |

## 6. Project Folder Structure

```text
placement-drive-candidate-approval-system/
├── frontend/                       # Static HTML/CSS/JS portals & 12 engine demo UIs
├── backend/                        # Express app, server, config, controllers, middleware, routes
├── engines/
│   ├── engine-1-ospp/              # FCFS, Priority, Semaphore Mutex, Banker's Algorithm
│   ├── engine-2-dsa/               # Interval Overlap, Greedy Room Allocation
│   ├── engine-3-web-tech/          # Form Validation, RBAC wrappers
│   ├── engine-4-software-engineering/ # Traceability Matrix, Test Runner
│   └── engine-5-dbms/              # Transactions Simulation, Triggers & Stored Procedures
├── database/
│   ├── schema/                     # Active database_schema.sql & archived legacy_schema.sql
│   ├── migrations/                 # init_mysql.js
│   ├── seeds/                      # seed_data.sql
│   └── procedures/                 # stored_procedure.sql, trigger.sql
├── tests/
│   └── engine-tests/               # test_all_engines.js, test_all_endpoints.js, test_management_apis.js
├── docs/                           # Architecture, API, Testing, Screenshots, Gate 3 Evidence
├── .gitignore
├── package.json
└── README.md
```

## 7. Installation and Execution Instructions

1. **Install dependencies:**
   ```bash
   npm install
   ```
2. **Configure environment:**
   Copy `backend/.env.example` to `backend/.env` and set your MySQL and JWT values:
   ```env
   PORT=5000
   DB_HOST=localhost
   DB_USER=root
   DB_PASSWORD=
   DB_NAME=placement_management
   DB_PORT=3306
   JWT_SECRET=<your_secret_here>
   ```
3. **Initialize MySQL database (optional — app falls back to in-memory store if MySQL is offline):**
   ```bash
   npm run setup-db
   ```
4. **Start the server:**
   ```bash
   npm start
   ```
   Open `http://localhost:5000` in your browser.

## 8. Testing Instructions
```bash
npm run test-all
node tests/engine-tests/test_all_endpoints.js
node tests/engine-tests/test_management_apis.js
```

## 9. Team Contribution
*(Add verified team member names, USNs, and individual module contributions before Gate 3 submission.)*
