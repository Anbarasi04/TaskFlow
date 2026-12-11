import mongoose from 'mongoose';

const attachmentSchema = new mongoose.Schema({
  url: String, publicId: String, name: String,
  size: Number, mime: String,
  kind: { type: String, enum: ['image', 'file'] },
}, { _id: false });

const messageSchema = new mongoose.Schema({
  project: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
  sender:  { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  text:    { type: String, trim: true, maxlength: 2000, default: '' },
  attachments: [attachmentSchema],
}, { timestamps: true });

messageSchema.index({ project: 1, createdAt: -1 });
export default mongoose.model('Message', messageSchema);