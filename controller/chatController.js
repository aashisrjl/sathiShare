const Chat = require("../model/chatModel");
const { normalizeIp } = require("../utils/normalizeIp");

exports.chat = async (req, res) => {
    const msgg = await Chat.find().sort({ createdAt: 1 });
    const clientIp = normalizeIp(req.connection.remoteAddress);
    const [error] = req.flash('error');
    const [success] = req.flash('success');
    res.render("chat", { msgg, clientIp, error, success });
};
