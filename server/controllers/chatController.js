import streamifier from 'streamifier';
import cloudinary from '../config/cloudinary.js';
import Message from '../models/Message.js';
import Project from '../models/Project.js';
import { notify } from '../utils.js';

const isMember = async (projectId, userId) =>
  !!(await Project.exists({ _id: projectId, 'members.user': userId }));

const uploadOne = (file, projectId) => new Promise((resolve, reject) => {
  const stream = cloudinary.uploader.upload_stream(
    { folder: `taskflow/${projectId}`, resource_type: 'auto' },
    (err, r) => err ? reject(err) : resolve({
      url: r.secure_url, publicId: r.public_id, name: file.originalname,
      size: file.size, mime: file.mimetype,
      kind: file.mimetype.startsWith('image/') ? 'image' : 'file',
    }));
  streamifier.createReadStream(file.buffer).pipe(stream);
});

export const uploadFiles = async (req, res) => {
  const { projectId } = req.params;
  if (!(await isMember(projectId, req.user._id)))
    return res.status(403).json({ message: 'Not a project member' });
  if (!req.files?.length) return res.status(400).json({ message: 'No files' });
  const attachments = await Promise.all(req.files.map(f => uploadOne(f, projectId)));
  const recipients = project.members
    .filter(m => !m.user.equals(req.user._id))
    .map(m => m.user);
  recipients.forEach(u => notify(u, `${req.user.name} uploaded ${attachments.length} file(s)`, `/projects/${projectId}/chat`));
  res.json({ attachments });
};

export const getMessages = async (req, res) => {
  const { projectId } = req.params;
  if (!(await isMember(projectId, req.user._id)))
    return res.status(403).json({ message: 'Not a project member' });
  const limit = Math.min(+req.query.limit || 30, 50);
  const q = { project: projectId };
  if (req.query.before) q.createdAt = { $lt: new Date(req.query.before) };
  const msgs = await Message.find(q).sort({ createdAt: -1 }).limit(limit)
    .populate('sender', 'name avatar');
  res.json(msgs.reverse());
};