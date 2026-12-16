const express = require("express");
const app = express();
const port = process.env.PORT || 3000;

const dotenv = require('dotenv');
dotenv.config();
const connectToDatabase = require('./database/index.js');
connectToDatabase();

app.set("view engine", "ejs");
// Enable trusting proxy headers
app.set('trust proxy', true);
// to perform with file search delete 
// Middleware to get the client's IP address
const requestIp = require('request-ip');
app.use(requestIp.mw());

const fs = require('fs');
const path = require('path');
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

//messages
const flash = require('connect-flash')
const session = require("express-session")
app.use(session({
  secret: "aashishrijal",
  resave: false,
  saveUninitialized: false
}))
app.use(flash());

app.get('/robots.txt', (req, res) => {
  res.set({
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  });
  res.send(
    'User-agent: *\n' +
    'Disallow:\n\n' +
    'User-agent: Googlebot\n' +
    'Disallow:\n\n' +
    'Sitemap: https://sathishare.aashishrijal.com.np/sitemap.xml\n'
  );
});

app.get('/sitemap.xml', (req, res) => {
  res.type('application/xml');
  res.sendFile(path.join(__dirname, 'public/sitemap.xml'));
});

app.get('/',(req,res)=>{
  const [error] = req.flash('error');
  const [success] = req.flash('success');
  res.render('home.ejs',{error,success})
})



// require database table to access in this project 
const Chat = require('./model/chatModel.js');
const Text = require('./model/textModel.js');
const File = require('./model/fileModel.js');


const chatRoute = require('./route/chatRoute.js')
const fileRoute = require('./route/fileRoute.js')
const textRoute = require('./route/textRoute.js')

app.use("",chatRoute);
app.use("",fileRoute);
app.use("",textRoute);

const jwt = require("jsonwebtoken")
//give access the css folder to the node js 
app.use(express.static('public/'));
// app.use(express.static('src/'));
app.use('/storage', express.static(path.join(__dirname, 'storage')));
app.use(express.static('storage/'))

const socketio = require('socket.io');




// require bcrypt which is used to hashed the password (bcrypt.hashSync(password,10))
const bcrypt = require('bcrypt');
const cookies = require('cookie-parser');
const { promisify } = require("util");
app.use(cookies())



// 404 Error Page
app.use((req, res, next) => {
  res.status(404).render('404.ejs');
});
// 500 Error Page
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).render('500.ejs');
});

//  app.use((err, req, res, next) => {
//     console.error(err.stack);
//     res.status(500).send('Something went wrong!');
// });


//allocate port number to the server 
const server = app.listen(port,()=>{
    console.log(`project has started at port ${port}`);
})

// const io = socketio(server,{
//   cors:{
//     origin: "*"
//   }
// })
const io = socketio(server);

io.on('connection', (socket) => {

  let clientIp = socket.request.connection.remoteAddress;//socket.handshake.headers['x-forwarded-for'] || 
  clientIp = normalizeIp(clientIp);

  socket.on('message', async (msg) => {
    try {
      if (!msg || typeof msg.message !== 'string') return;
      // Trim only leading/trailing whitespace; preserve internal newlines
      const message = msg.message.replace(/^\s+|\s+$/g, '').slice(0, 5000);
      if (!message) return;
      const userName = (typeof msg.userName === 'string' && msg.userName.trim())
        ? msg.userName.trim().slice(0, 40)
        : 'Unknown';

      const saved = await Chat.create({
        ipAddress: clientIp,
        message,
        userName,
        socketId: socket.id
      });

      io.emit('broadcast', {
        message,
        userName,
        socketId: socket.id,
        ipAddress: clientIp,
        createdAt: saved.createdAt
      });
    } catch (err) {
      console.error('Chat message error:', err);
      socket.emit('chatError', 'Your message could not be sent. Please try again.');
    }
  });

  socket.on('disconnect', () => {
    console.log('User disconnected');
  });
});
// deletes msg after create 10min
const cron = require('node-cron');
const { normalizeIp } = require("./utils/normalizeIp.js");

//delete chat
cron.schedule('* * * * *', async () => {
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000);

  try {
    const result = await Chat.deleteMany({
      createdAt: { $lt: tenMinutesAgo }
    });
    if (result.deletedCount) console.log(`${result.deletedCount} old chat messages deleted.`);
  } catch (error) {
    console.error('Error deleting old messages:', error);
  }
});


// ----------------------
// Delete files (after 24 hours) - removes the stored bytes too
// ----------------------
const { removeStoredFile } = require('./controller/fileController.js');
cron.schedule("*/5 * * * *", async () => {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);

  try {
    const expired = await File.find({ timestamp: { $lt: cutoff } });
    for (const file of expired) {
      await removeStoredFile(file);
      await File.deleteOne({ _id: file._id });
    }
    if (expired.length) console.log(`Files: ${expired.length} expired files deleted`);
  } catch (error) {
    console.error("File cleanup error:", error);
  }
});


// ----------------------
// Delete text (after 7 days)
// ----------------------
cron.schedule("*/5 * * * *", async () => {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  try {
    const result = await Text.deleteMany({ timestamp: { $lt: cutoff } });
    if (result.deletedCount) console.log(`Texts: ${result.deletedCount} expired texts deleted`);
  } catch (error) {
    console.error("Text cleanup error:", error);
  }
});

if (process.env.NODE_ENV === 'production') {
  const keepAliveUrl = process.env.RENDER_EXTERNAL_URL || 'https://sathishare.aashishrijal.com.np';
  setInterval(async () => {
    try {
      const res = await fetch(keepAliveUrl);
      console.log('Keep-alive ping:', res.status);
    } catch (err) {
      console.error('Keep-alive ping failed:', err.message);
    }
  }, 14 * 60 * 1000);
}

