const express = require('express');
const { postFiles, getFilesByUserId, deleteFile, renderEmail, sendmail, handleSearch, getMyFiles } = require('../controller/fileController');
const { multer, storage } = require('../middleware/multerConfig');
const { errorHandler, failRedirect } = require('../middleware/errorHandler');

const MAX_FILE_MB = 50;
const upload = multer({ storage, limits: { fileSize: MAX_FILE_MB * 1024 * 1024, files: 20 } });
const router = express.Router();

// Run multer ourselves so upload problems become a friendly toast, not a crash page.
function handleUpload(req, res, next) {
  upload.array('file')(req, res, (err) => {
    if (!err) return next();
    console.error('Upload error:', err);
    let message = 'Upload failed. Please try again.';
    if (err.code === 'LIMIT_FILE_SIZE') message = `Each file must be smaller than ${MAX_FILE_MB} MB.`;
    else if (err.code === 'LIMIT_FILE_COUNT') message = 'You can upload up to 20 files at once.';
    return failRedirect(req, res, message);
  });
}

router.route('/file').post(handleUpload, errorHandler(postFiles));
router.route('/file/:userId').get(errorHandler(getFilesByUserId));
router.route('/file/delete/:id').get(errorHandler(deleteFile));
router.route('/file/email/:file(*)').get(errorHandler(renderEmail));
router.route('/file/send/:file(*)').post(errorHandler(sendmail));
router.route('/search').get((req, res) => {
  const q = (req.query.q || '').trim();
  if (!q) {
    req.flash('error', 'Please enter a code to search.');
    return res.redirect('/');
  }
  res.redirect(`/search/${encodeURIComponent(q)}`);
});
router.route('/search/:id').get(errorHandler(handleSearch));
router.route('/myfiles').get(errorHandler(getMyFiles));

module.exports = router;
