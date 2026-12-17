/**
 * Engine 3: Web Technology — Role-Based Access Control (RBAC)
 * Re-exports JWT authentication and role authorization middleware.
 */
const { authenticateToken, JWT_SECRET } = require('../../../backend/middleware/authMiddleware');
const { authorizeRoles } = require('../../../backend/middleware/roleMiddleware');

module.exports = {
  authenticateToken,
  authorizeRoles,
  JWT_SECRET
};
