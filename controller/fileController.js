const mongoose = require("mongoose");
const fs = require('fs');
const path = require('path');
const File = require("../model/fileModel");
const Text = require("../model/textModel");
const sendEmail = require("../utils/sendMail");
const { cloudinary, cloudinaryExtensions } = require('../middleware/multerConfig');

const STORAGE_DIR = path.join(__dirname, '..', 'storage');
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function generateUserId() {
    return 'f' + Math.floor(1000 + Math.random() * 9000); // e.g. f4821
}

function getClientIp(req) {
    return req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip;
}

function readFlash(req) {
    const [error] = req.flash('error');
    const [success] = req.flash('success');
    return { error, success };
}

function resourceTypeFor(publicId, fileUrl) {
    if (fileUrl && fileUrl.includes('/video/upload/')) return 'video';
    if (fileUrl && fileUrl.includes('/raw/upload/')) return 'raw';
    const ext = path.extname(fileUrl || publicId || '').toLowerCase();
    return ['.mp4', '.webm', '.mov', '.avi', '.mkv'].includes(ext) ? 'video' : 'image';
}

// Remove the stored bytes for a File document (Cloudinary or local disk).
async function removeStoredFile(file) {
    if (!file.publicId) return;
    try {
        if (file.publicId.startsWith('sathishare/')) {
            await cloudinary.uploader.destroy(file.publicId, {
                resource_type: resourceTypeFor(file.publicId, file.file),
            });
        } else {
            // basename() stops a crafted publicId from escaping the storage folder
            const localPath = path.join(STORAGE_DIR, path.basename(file.publicId));
            if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
        }
    } catch (err) {
        console.error("Error deleting stored file:", file.publicId, err);
    }
}
exports.removeStoredFile = removeStoredFile;

exports.postFiles = async (req, res) => {
    if (!req.files || req.files.length === 0) {
        req.flash('error', 'Please choose at least one file to upload.');
        return res.redirect('back');
    }

    const ipAddress = getClientIp(req);
    const existing = await File.findOne({ ipAddress });
    const userId = existing ? existing.userId : generateUserId();

    for (const f of req.files) {
        const ext = path.extname(f.originalname).toLowerCase();
        const isCloudinary = cloudinaryExtensions.includes(ext);
        await File.create({
            userId,
            ipAddress,
            // multer-storage-cloudinary: .path = URL, .filename = public_id
            file: isCloudinary ? f.path : `/storage/${f.filename}`,
            publicId: f.filename,
        });
    }

    const count = req.files.length;
    req.flash('success', `${count} file${count > 1 ? 's' : ''} uploaded! Your code is ${userId}.`);
    res.redirect(`/file/${userId}`);
};

exports.getFilesByUserId = async (req, res) => {
    const flash = readFlash(req);
    const { userId } = req.params;

    const files = await File.find({ userId }).sort({ timestamp: -1 });
    if (files.length === 0) {
        req.flash('error', `No files found for code "${userId}".`);
        return res.redirect("/");
    }

    res.render("files", { files, url: process.env.BASE_URL, userId, ...flash });
};

exports.deleteFile = async (req, res) => {
    const { id } = req.params;
    const file = mongoose.isValidObjectId(id) ? await File.findById(id) : null;

    if (!file) {
        req.flash('error', 'That file was already deleted or has expired.');
        return res.redirect("/");
    }
    if (getClientIp(req) !== file.ipAddress) {
        req.flash('error', 'Only the device that uploaded this file can delete it.');
        return res.redirect(`/file/${file.userId}`);
    }

    await removeStoredFile(file);
    await File.findByIdAndDelete(id);
    req.flash('success', 'File deleted.');
    const remaining = await File.countDocuments({ userId: file.userId });
    res.redirect(remaining ? `/file/${file.userId}` : '/');
};

// ---------- Email ----------
exports.renderEmail = async (req, res) => {
    res.render('email.ejs', { file: req.params.file, ...readFlash(req) });
};

exports.sendmail = async (req, res) => {
    const file = req.params.file;
    const email = (req.body.email || '').trim();
    const backToForm = "/file/email/" + encodeURIComponent(file);

    if (!EMAIL_RE.test(email)) {
        req.flash('error', 'Please enter a valid email address.');
        return res.redirect(backToForm);
    }

    // Local files are stored as relative /storage/... paths; email needs a full URL.
    let fileUrl = file;
    if (fileUrl.startsWith('/')) {
        const base = process.env.BASE_URL || `${req.protocol}://${req.get('host')}`;
        fileUrl = base.replace(/\/$/, '') + fileUrl;
    }
    let fileName = fileUrl.split('/').pop().split('?')[0];
    try { fileName = decodeURIComponent(fileName); } catch (_) { /* keep raw name */ }
    const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const htmlTemplate = `
    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
        <div style="text-align: center; margin-bottom: 24px;">
            <h1 style="color: #4f46e5; margin: 0;">SathiShare</h1>
            <p style="color: #64748b; margin: 4px 0 0;">Seamless Sharing with Friends</p>
        </div>
        <div style="padding: 24px; background-color: #f8fafc; border-radius: 8px; margin-bottom: 24px;">
            <p style="margin: 0 0 16px; color: #1e293b; font-size: 16px;">Hello!</p>
            <p style="margin: 0 0 24px; color: #475569; line-height: 1.6;">You have received a file from SathiShare: <strong>${esc(fileName)}</strong>. Click the button below to download it.</p>
            <div style="text-align: center;">
                <a href="${esc(fileUrl)}" style="display: inline-block; padding: 14px 28px; background-color: #4f46e5; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 600; font-size: 16px;">Download File</a>
            </div>
            <p style="margin: 24px 0 0; color: #94a3b8; font-size: 12px; text-align: center;">Shared files are removed automatically after 24 hours.</p>
        </div>
        <div style="text-align: center; color: #94a3b8; font-size: 12px;">
            <p style="margin: 0;">&copy; ${new Date().getFullYear()} SathiShare. All rights reserved.</p>
        </div>
    </div>`;

    try {
        await sendEmail({
            email,
            subject: "📁 File received from SathiShare",
            text: `You have received a file from SathiShare: ${fileName}. Download it here: ${fileUrl}`,
            html: htmlTemplate,
        });
        req.flash("success", `File sent to ${email}.`);
        // Go back to the file list this file belongs to, if we can find it.
        const owner = await File.findOne({ file }).select('userId');
        return res.redirect(owner ? `/file/${owner.userId}` : '/');
    } catch (error) {
        console.error("Error sending email:", error);
        req.flash("error", "The email could not be sent. Please try again.");
        return res.redirect(backToForm);
    }
};

// ---------- Search ----------
exports.handleSearch = async (req, res) => {
    const id = (req.params.id || '').trim();
    if (!id) {
        req.flash('error', 'Please enter a code to search.');
        return res.redirect('/');
    }

    const [hasFiles, hasTexts] = await Promise.all([
        File.exists({ userId: id }),
        Text.exists({ userId: id }),
    ]);

    if (hasFiles) return res.redirect(`/file/${encodeURIComponent(id)}`);
    if (hasTexts) return res.redirect(`/text/${encodeURIComponent(id)}`);

    req.flash('error', `Nothing found for code "${id}". It may have expired.`);
    return res.redirect('/');
};

exports.getMyFiles = async (req, res) => {
    const existing = await File.findOne({ ipAddress: getClientIp(req) });
    if (!existing) {
        req.flash('error', "You haven't shared any files from this device yet.");
        return res.redirect('/');
    }
    res.redirect(`/file/${existing.userId}`);
};
