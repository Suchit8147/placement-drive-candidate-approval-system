/**
 * Engine 3: Web Technology — Form Validation
 * Re-exports server-side validation middleware and documents client-side validator.
 */
const validationMiddleware = require('../../../backend/middleware/validationMiddleware');

module.exports = {
  ...validationMiddleware
};
