const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const app = require('../../backend/app');
const FormValidator = require('../../frontend/js/validation');
const { validateRegistration, validateInterviewScheduling } = require('../../backend/middleware/validationMiddleware');
const { JWT_SECRET } = require('../../backend/middleware/authMiddleware');

function runMiddleware(mw, body = {}) {
  return new Promise((resolve) => {
    let statusCode = 200;
    const req = { body };
    const res = {
      status(code) { statusCode = code; return this; },
      json(payload) { resolve({ nextCalled: false, statusCode, payload }); }
    };
    mw(req, res, () => resolve({ nextCalled: true, statusCode: 200, payload: null }));
  });
}

async function runTests() {
  const results = [];
  async function test(id, scenario, fn) {
    try {
      const detail = await fn();
      results.push({ id, engine: 'Engine 3 (Web Tech)', scenario, status: 'PASS', detail: detail || 'Verified' });
    } catch (err) {
      results.push({ id, engine: 'Engine 3 (Web Tech)', scenario, status: 'FAIL', detail: err.message });
    }
  }

  const server = app.listen(0);
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  async function reqJson(method, path, body = null, headers = {}) {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...headers },
      body: body ? JSON.stringify(body) : undefined
    });
    return { status: res.status, data: await res.json() };
  }

  try {
    // --- 3.1 Form Validation ---
    await test('WEB-VAL-01', 'All fields empty rejected by validateRegistration & validate-demo', async () => {
      const mw = await runMiddleware(validateRegistration, {});
      assert.equal(mw.nextCalled, false);
      assert.equal(mw.statusCode, 400);
      assert.ok(mw.payload.errors.length >= 3);

      const api = await reqJson('POST', '/api/webtech/validate-demo', { formType: 'student_registration', formData: {} });
      assert.equal(api.status, 200);
      assert.equal(api.data.isValid, false);
      return `Middleware returned 400 (${mw.payload.errors.length} errors); API isValid=false`;
    });

    await test('WEB-VAL-02', 'Missing required fields & invalid email rejected', async () => {
      assert.equal(FormValidator.isRequired('   ', 'Name').valid, false);
      assert.equal(FormValidator.isValidEmail('bad-email@').valid, false);
      const mw = await runMiddleware(validateRegistration, { email: 'not-an-email', password: 'password123', role: 'student' });
      assert.equal(mw.statusCode, 400);
      assert.ok(mw.payload.errors.some(e => /Invalid email/i.test(e)));
      return 'Blank required field & invalid email rejected';
    });

    await test('WEB-VAL-03', 'Boundary password length (5 vs 6) & CGPA bounds (0.00, 10.00, -0.1, 10.1)', async () => {
      assert.equal(FormValidator.isValidPassword('12345', 6).valid, false);
      assert.equal(FormValidator.isValidPassword('123456', 6).valid, true);
      assert.equal(FormValidator.isNumericInRange('0.00', 0, 10, 'CGPA').valid, true);
      assert.equal(FormValidator.isNumericInRange('10.00', 0, 10, 'CGPA').valid, true);
      assert.equal(FormValidator.isNumericInRange('-0.1', 0, 10, 'CGPA').valid, false);
      assert.equal(FormValidator.isNumericInRange('10.1', 0, 10, 'CGPA').valid, false);
      return 'Boundary checks for password (5/6) and CGPA (0/10/-0.1/10.1) passed';
    });

    await test('WEB-VAL-04', 'Invalid interview scheduling formats & inverted time rejected', async () => {
      const mw = await runMiddleware(validateInterviewScheduling, {
        room_id: 'abc',
        interviewer_id: null,
        start_time: '2026-11-20 12:00:00',
        end_time: '2026-11-20 11:00:00'
      });
      assert.equal(mw.statusCode, 400);
      assert.ok(mw.payload.errors.length >= 3);
      return `Rejected malformed IDs and inverted time (${mw.payload.errors.length} errors)`;
    });

    await test('WEB-VAL-05', 'Valid student_registration submission passes client & API validation', async () => {
      const api = await reqJson('POST', '/api/webtech/validate-demo', {
        formType: 'student_registration',
        formData: { name: 'Aarav', email: 'aarav@college.edu', password: 'secret123', cgpa: '8.95' }
      });
      assert.equal(api.status, 200);
      assert.equal(api.data.isValid, true);
      return 'Valid student registration accepted';
    });

    // --- 3.2 Role-Based Access Control (Real JWT & Middleware) ---
    const adminToken = jwt.sign({ id: 1, email: 'admin@college.edu', role: 'admin' }, JWT_SECRET, { expiresIn: '1h' });
    const hrToken = jwt.sign({ id: 5, email: 'hr@google.com', role: 'hr' }, JWT_SECRET, { expiresIn: '1h' });
    const studentToken = jwt.sign({ id: 2, email: 'student1@college.edu', role: 'student' }, JWT_SECRET, { expiresIn: '1h' });
    const expiredToken = jwt.sign({ id: 1, email: 'admin@college.edu', role: 'admin' }, JWT_SECRET, { expiresIn: -10 });
    const missingRoleToken = jwt.sign({ id: 99, email: 'norole@college.edu' }, JWT_SECRET, { expiresIn: '1h' });

    await test('WEB-RBAC-01', 'Admin, Coordinator (hr), and Candidate (student) access authorized routes', async () => {
      const rAdmin = await reqJson('GET', '/api/webtech/admin-only', null, { Authorization: `Bearer ${adminToken}` });
      const rHr = await reqJson('GET', '/api/webtech/hr-only', null, { Authorization: `Bearer ${hrToken}` });
      const rStudent = await reqJson('GET', '/api/webtech/student-only', null, { Authorization: `Bearer ${studentToken}` });
      const rProfile = await reqJson('GET', '/api/auth/profile', null, { Authorization: `Bearer ${studentToken}` });
      assert.equal(rAdmin.status, 200);
      assert.equal(rHr.status, 200);
      assert.equal(rStudent.status, 200);
      assert.equal(rProfile.status, 200);
      return 'admin, hr, student, and /api/auth/profile all returned 200';
    });

    await test('WEB-RBAC-02', 'Unauthorized role access returns 403 Forbidden', async () => {
      const r1 = await reqJson('GET', '/api/webtech/admin-only', null, { Authorization: `Bearer ${studentToken}` });
      const r2 = await reqJson('GET', '/api/webtech/admin-only', null, { Authorization: `Bearer ${hrToken}` });
      assert.equal(r1.status, 403);
      assert.equal(r2.status, 403);
      return 'Student and HR blocked from admin-only (403)';
    });

    await test('WEB-RBAC-03', 'Missing authentication token returns 401 Unauthorized', async () => {
      const r = await reqJson('GET', '/api/webtech/admin-only');
      assert.equal(r.status, 401);
      return 'Missing Bearer token returned 401';
    });

    await test('WEB-RBAC-04', 'Invalid/tampered token returns 403 Forbidden', async () => {
      const r = await reqJson('GET', '/api/webtech/admin-only', null, { Authorization: 'Bearer invalid.jwt.token' });
      assert.equal(r.status, 403);
      return 'Invalid JWT returned 403';
    });

    await test('WEB-RBAC-05', 'Expired token returns 403 Forbidden', async () => {
      const r = await reqJson('GET', '/api/webtech/admin-only', null, { Authorization: `Bearer ${expiredToken}` });
      assert.equal(r.status, 403);
      return 'Expired JWT returned 403';
    });

    await test('WEB-RBAC-06', 'Token missing role claim returns 401 Unauthorized', async () => {
      const r = await reqJson('GET', '/api/webtech/admin-only', null, { Authorization: `Bearer ${missingRoleToken}` });
      assert.equal(r.status, 401);
      return 'Token without role claim rejected with 401';
    });
  } finally {
    server.close();
  }

  return results;
}

if (require.main === module) {
  runTests().then((res) => {
    const failed = res.filter(r => r.status === 'FAIL');
    console.log(`Engine 3 (Web Tech): ${res.length - failed.length}/${res.length} Passed`);
    if (failed.length) {
      console.error(failed);
      process.exit(1);
    }
  });
}

module.exports = { runTests };
