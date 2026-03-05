const express = require('express');
const router = express.Router();
const productionController = require('../controllers/productionController');
const { authMiddleware, requireRoles } = require('../middleware/auth');

router.post('/', authMiddleware, requireRoles('admin', 'operator'), productionController.createProduction);
router.get('/summary', authMiddleware, requireRoles('admin', 'supervisor'), productionController.getSummary);

module.exports = router;
