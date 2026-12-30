const express = require('express');
const protect = require('../middleware/authMiddleware');
const { assistTask } = require('../controllers/aiController');

const router = express.Router();
router.post('/task-assist', protect, assistTask);

module.exports = router;
