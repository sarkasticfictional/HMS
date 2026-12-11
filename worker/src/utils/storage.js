import { base64ToBytes, bytesToBase64 } from './crypto.js';

// Split large D1 fallback uploads into 240 KB binary chunks (~320 KB base64) to stay well under D1 row limits
const D1_CHUNK_BYTES = 240 * 1024;

export async function storeUploadedObject(env, filename, bytes, contentType) {
  // Prefer Cloudflare R2 whenever bound
  if (env.UPLOADS && typeof env.UPLOADS.put === 'function') {
    await env.UPLOADS.put(filename, bytes, {
      httpMetadata: { contentType },
    });
    return { backend: 'r2' };
  }

  // Transparent D1 chunked fallback when R2 is not enabled on the account
  const totalChunks = Math.max(1, Math.ceil(bytes.length / D1_CHUNK_BYTES));
  const statements = [
    env.DB.prepare('DELETE FROM uploaded_file_chunks WHERE filename = ?').bind(filename),
    env.DB.prepare(
      'INSERT OR REPLACE INTO uploaded_files (filename, content_type, size_bytes, chunk_count) VALUES (?, ?, ?, ?)'
    ).bind(filename, contentType, bytes.length, totalChunks),
  ];

  for (let i = 0; i < totalChunks; i += 1) {
    const slice = bytes.subarray(i * D1_CHUNK_BYTES, (i + 1) * D1_CHUNK_BYTES);
    statements.push(
      env.DB.prepare(
        'INSERT INTO uploaded_file_chunks (filename, chunk_index, data_base64) VALUES (?, ?, ?)'
      ).bind(filename, i, bytesToBase64(slice))
    );
  }

  await env.DB.batch(statements);
  return { backend: 'd1' };
}

export async function readUploadedObject(env, filename) {
  if (env.UPLOADS && typeof env.UPLOADS.get === 'function') {
    const obj = await env.UPLOADS.get(filename);
    if (obj) {
      return {
        body: obj.body,
        contentType: obj.httpMetadata?.contentType || 'application/octet-stream',
        etag: obj.httpEtag,
      };
    }
  }

  const meta = await env.DB.prepare('SELECT content_type, size_bytes FROM uploaded_files WHERE filename = ?')
    .bind(filename)
    .first();
  if (!meta) return null;

  const { results: chunks } = await env.DB.prepare(
    'SELECT data_base64 FROM uploaded_file_chunks WHERE filename = ? ORDER BY chunk_index ASC'
  )
    .bind(filename)
    .all();

  if (!chunks || chunks.length === 0) return null;

  const decodedParts = chunks.map((c) => base64ToBytes(c.data_base64));
  const totalLen = decodedParts.reduce((sum, part) => sum + part.length, 0);
  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const part of decodedParts) {
    combined.set(part, offset);
    offset += part.length;
  }

  return {
    body: combined,
    contentType: meta.content_type || 'application/octet-stream',
    etag: `"${filename}-${meta.size_bytes}"`,
  };
}
