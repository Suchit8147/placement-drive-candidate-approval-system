# Engine 3: Web Technology — Frontend and API Engineering

## Purpose and Responsibilities
Enforces client-side and server-side input validation, stateless JWT authentication, and Role-Based Access Control (RBAC) across `admin`, `student`, `hr`, and `interviewer` roles.

## Implementations (2 / 2)

### 1. Form Validation Demo
- **Sources:**
  - Client-side: `frontend/js/validation.js` (`FormValidator`)
  - Server-side: `backend/middleware/validationMiddleware.js` (`validateRegistration`, `validateLogin`, `validateDriveCreation`, `validateInterviewScheduling`)
  - Engine wrapper: `engines/engine-3-web-tech/form-validation/index.js`
- **Frontend UI:** `frontend/pages/admin/web-form-validation.html`
- **Endpoint:** `POST /api/webtech/validate-demo`
- **Concepts:** Regex email validation, password length >= 6, numeric CGPA bounds `[0.00, 10.00]`, and `end_time > start_time` chronological checks.
- **Input:** `{ formType: 'student_registration' | 'interview_scheduling', formData: { ... } }`
- **Output:** `{ success, formType, isValid, validationResults, timestamp }`

### 2. Role-Based Access Control (RBAC)
- **Sources:**
  - `backend/middleware/authMiddleware.js` (`authenticateToken` — Bearer JWT verification)
  - `backend/middleware/roleMiddleware.js` (`authorizeRoles(...allowedRoles)`)
  - `backend/routes/webTechRoutes.js`
  - Engine wrapper: `engines/engine-3-web-tech/role-based-access/index.js`
- **Frontend UI:** `frontend/pages/admin/web-rbac.html`
- **Endpoints:**
  - Protected routes: `GET /api/webtech/admin-only`, `/student-only`, `/hr-only`, `/interviewer-only`
  - Simulator: `POST /api/webtech/simulate-rbac`
- **Concepts:** HTTP `401` on missing token, HTTP `403` on invalid token or unauthorized role, HTTP `200` when role is permitted.

## Dependencies
- `jsonwebtoken`, `bcryptjs`, `backend/routes/authRoutes.js`, `backend/routes/webTechRoutes.js`.

## Execution Instructions
- **CLI Verification:** `npm run test-all`
- **API Verification:** `node tests/engine-tests/test_all_endpoints.js`
