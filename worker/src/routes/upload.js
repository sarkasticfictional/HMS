import { Hono } from 'hono';
import { requireAdminOrStaff } from '../middleware/auth.js';
import { readUploadedObject, storeUploadedObject } from '../utils/storage.js';

const upload = new Hono();

const MIME_TO_EXT = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
};

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

function sanitizeSvgContent(raw) {
  let cleaned = String(raw || '');
  cleaned = cleaned.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
  cleaned = cleaned.replace(/<foreignObject\b[^>]*>[\s\S]*?<\/foreignObject>/gi, '');
  cleaned = cleaned.replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  cleaned = cleaned.replace(/(href|xlink:href)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  return cleaned;
}

upload.post('/', requireAdminOrStaff(['Manager']), async (c) => {
  const formData = await c.req.formData().catch(() => null);
  if (!formData) return c.json({ error: 'Invalid multipart form data' }, 400);

  const file = formData.get('image');
  if (!file || typeof file === 'string') {
    return c.json({ error: 'No image file uploaded' }, 400);
  }

  const contentType = file.type || '';
  if (!Object.prototype.hasOwnProperty.call(MIME_TO_EXT, contentType)) {
    return c.json({ error: 'Only image files (SVG, PNG, JPG, WEBP, GIF) are allowed' }, 400);
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return c.json({ error: 'File size exceeds 5 MB limit' }, 400);
  }

  const ext = MIME_TO_EXT[contentType];
  const origName = file.name || 'image';
  const dotIdx = origName.lastIndexOf('.');
  const rawBase = dotIdx > 0 ? origName.slice(0, dotIdx) : origName;
  const safeBase = rawBase.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'image';
  const filename = `${Date.now()}-${safeBase}${ext}`;

  let bytes = new Uint8Array(await file.arrayBuffer());

  if (contentType === 'image/svg+xml') {
    const rawText = new TextDecoder().decode(bytes);
    if (!/<svg[\s>]/i.test(rawText)) {
      return c.json({ error: 'Uploaded file is not a valid SVG image' }, 400);
    }
    bytes = new TextEncoder().encode(sanitizeSvgContent(rawText));
  }

  await storeUploadedObject(c.env, filename, bytes, contentType);

  return c.json(
    {
      url: `/uploads/${filename}`,
      filename,
    },
    201
  );
});

export async function serveUploadedFile(c) {
  const filename = c.req.param('filename');
  if (!filename || filename.includes('..') || filename.includes('/')) {
    return c.json({ error: 'Invalid filename' }, 400);
  }

  const obj = await readUploadedObject(c.env, filename);
  if (!obj) {
    return c.json({ error: 'File not found' }, 404);
  }

  const headers = new Headers();
  headers.set('Content-Type', obj.contentType);
  headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  if (obj.etag) headers.set('ETag', obj.etag);
  return new Response(obj.body, { status: 200, headers });
}

export default upload;
