const mongoose = require("mongoose");
const Text = require("../model/textModel");

function generateUserId() {
    return Math.floor(1000 + Math.random() * 9000).toString(); // random 4-digit code
}

function getClientIp(req) {
    return req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip;
}

function readFlash(req) {
    const [error] = req.flash('error');
    const [success] = req.flash('success');
    return { error, success };
}

exports.renderTextPage = (req, res) => {
    res.render('text.ejs', readFlash(req));
};

exports.getMyTexts = async (req, res) => {
    const existing = await Text.findOne({ ipAddress: getClientIp(req) });
    if (!existing) {
        req.flash('error', "You haven't shared any text from this device yet.");
        return res.redirect('/');
    }
    res.redirect(`/text/${existing.userId}`);
};

exports.createText = async (req, res) => {
    const title = (req.body.title || '').trim();
    const text = req.body.text || '';
    if (!title || !text.trim()) {
        req.flash('error', 'Please enter both a title and some text.');
        return res.redirect('/text/post/');
    }

    const ipAddress = getClientIp(req);
    const existing = await Text.findOne({ ipAddress });
    const userId = existing ? existing.userId : generateUserId();

    await Text.create({ userId, title, text, ipAddress });
    req.flash('success', `Shared! Your code is ${userId}.`);
    res.redirect(`/text/${userId}`);
};

exports.getAllText = async (req, res) => {
    const flash = readFlash(req);
    const { userId } = req.params;
    const texts = await Text.find({ userId }).sort({ timestamp: -1 });
    if (texts.length === 0) {
        req.flash('error', `No text found for code "${userId}".`);
        return res.redirect('/');
    }
    res.render("allText", { texts, ...flash });
};

exports.getSingleText = async (req, res) => {
    const flash = readFlash(req);
    const { id } = req.params;
    const text = mongoose.isValidObjectId(id) ? await Text.findById(id) : null;
    if (!text) {
        req.flash('error', 'That snippet does not exist or has expired.');
        return res.redirect('/');
    }
    res.render('singleText', { text, ...flash });
};

exports.deleteText = async (req, res) => {
    const { id } = req.params;
    const text = mongoose.isValidObjectId(id) ? await Text.findById(id) : null;
    if (!text) {
        req.flash('error', 'That snippet was already deleted or has expired.');
        return res.redirect('/');
    }
    if (getClientIp(req) !== text.ipAddress) {
        req.flash('error', 'Only the device that shared this snippet can delete it.');
        return res.redirect(`/text/${text.userId}`);
    }

    await Text.findByIdAndDelete(id);
    req.flash('success', 'Snippet deleted.');
    const remaining = await Text.countDocuments({ userId: text.userId });
    res.redirect(remaining ? `/text/${text.userId}` : '/');
};
