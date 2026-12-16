const express = require('express');
const { chat } = require('../controller/chatController');
const { errorHandler } = require('../middleware/errorHandler');
const router = express.Router();

router.route('/chat').get(errorHandler(chat));

module.exports = router;
