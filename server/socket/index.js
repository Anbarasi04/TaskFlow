import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Message from '../models/Message.js';
import Project from '../models/Project.js';
import { notify } from '../utils.js';
const online = new Map();

export const initSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: { origin: process.env.CLIENT_URL, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const payload = jwt.verify(socket.handshake.auth.token, process.env.JWT_SECRET);
      const user = await User.findById(payload.id).select('name avatar');
      if (!user) return next(new Error('Unauthorized'));
      socket.user = user;
      next();
    } catch { next(new Error('Unauthorized')); }
  });

  io.on('connection', (socket) => {
    const uid = socket.user._id.toString();

    if (!online.has(uid)) online.set(uid, new Set());
    online.get(uid).add(socket.id);
    socket.emit('presence:list', [...online.keys()]);
    if (online.get(uid).size === 1) socket.broadcast.emit('presence:update', { userId: uid, online: true });

    socket.on('project:join', async (projectId, ack) => {
      const ok = await Project.exists({ _id: projectId, 'members.user': uid });
      if (!ok) return ack?.({ error: 'Forbidden' });
      socket.join(`project:${projectId}`);
      ack?.({ ok: true });
    });

    socket.on('project:leave', (id) => socket.leave(`project:${id}`));
    socket.on('message:send', async ({ projectId, text, attachments = [] }, ack) => {
      try {
        if (!socket.rooms.has(`project:${projectId}`)) return ack?.({ error: 'Join the project first' });
        if (!text?.trim() && !attachments.length) return ack?.({ error: 'Empty message' });
        const msg = await Message.create({
          project: projectId, sender: uid, text: text?.trim() || '', attachments,
        });
        await msg.populate('sender', 'name avatar');
        io.to(`project:${projectId}`).emit('message:new', msg);
        ack?.({ ok: true });
        const project = await Project.findById(projectId);
        if (!project) {
          return ack?.({ error: 'Project not found' });
        }

        const recipients = project.members
          .filter(m => !m.user.equals(uid))
          .map(m => m.user);
        const currentUser = await User.findById(uid);
        recipients.forEach(u => notify(u, `${currentUser.name} sent a message`, `/projects/${projectId}/chat`));
      } catch { ack?.({ error: 'Failed to send' }); }
    });

    socket.on('typing', ({ projectId, isTyping }) =>
      socket.to(`project:${projectId}`).emit('typing', {
        userId: uid, name: socket.user.name, isTyping,
      }));

    socket.on('disconnect', async () => {
      const set = online.get(uid);
      set?.delete(socket.id);
      if (set && set.size === 0) {
        online.delete(uid);
        const lastSeen = new Date();
        await User.findByIdAndUpdate(uid, { lastSeen });
        io.emit('presence:update', { userId: uid, online: false, lastSeen });
      }
    });
  });
  return io;
};