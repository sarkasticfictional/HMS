import fs from 'node:fs';
import path from 'node:path';
import multer from 'multer';
import { BACKEND_ROOT } from '../config/db.js';

const uploadsDir = path.resolve(BACKEND_ROOT, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const ext = MIME_TO_EXT[file.mimetype] || '.png';
    const rawExt = path.extname(file.originalname || '');
    const base = path
      .basename(file.originalname || 'image', rawExt)
      .replace(/[^a-zA-Z0-9_-]/g, '-')
      .slice(0, 40) || 'image';
    cb(null, `${Date.now()}-${base}${ext}`);
  },
});

const fileFilter = (req, file, cb) => {
  if (Object.prototype.hasOwnProperty.call(MIME_TO_EXT, file.mimetype)) {
    cb(null, true);
  } else {
    const err = new Error('Only image files (SVG, PNG, JPG, WEBP, GIF) are allowed');
    err.status = 400;
    cb(err);
  }
};

function sanitizeSvgContent(raw) {
  let cleaned = String(raw || '');
  cleaned = cleaned.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  cleaned = cleaned.replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '');
  cleaned = cleaned.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  cleaned = cleaned.replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  return cleaned;
}

export const uploadMiddleware = multer({
  storage,
  fileFilter,
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function handleImageUpload(req, res) {
  if (!req.file) {
    return res.status(400).json({ error: 'No image file uploaded' });
  }

  if (req.file.mimetype === 'image/svg+xml') {
    try {
      const raw = fs.readFileSync(req.file.path, 'utf8');
      if (!/<svg[\s>]/i.test(raw)) {
        fs.unlinkSync(req.file.path);
        return res.status(400).json({ error: 'Uploaded file is not a valid SVG image' });
      }
      fs.writeFileSync(req.file.path, sanitizeSvgContent(raw), 'utf8');
    } catch {
      if (fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
      return res.status(400).json({ error: 'Failed to process SVG image' });
    }
  }

  return res.status(201).json({
    url: `/uploads/${req.file.filename}`,
    filename: req.file.filename,
  });
}
