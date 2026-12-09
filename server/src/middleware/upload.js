import multer from 'multer';
import { AppError } from '../utils/errors.js';

const MAX_FILE_SIZE_BYTES = 4 * 1024 * 1024; // 4 MB (fits Netlify Functions 6 MB base64-encoded Lambda payload cap)
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

const storage = multer.memoryStorage();

export const uploadSingleImage = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
    fields: 20,
    fieldSize: 8 * 1024,
  },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
      return cb(
        new AppError(
          400,
          'INVALID_FILE_TYPE',
          'Only JPEG, PNG, and WebP images are permitted.'
        )
      );
    }
    cb(null, true);
  },
}).single('image');

/**
 * Validates file magic bytes so MIME spoofing is rejected before temporary Gemini multimodal processing.
 */
export function validateImageBuffer(file) {
  if (!file || !file.buffer || file.buffer.length < 12) {
    throw new AppError(400, 'INVALID_IMAGE', 'Uploaded image file is empty or corrupted.');
  }

  const buf = file.buffer;
  const isJpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const isPng =
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a;
  const isWebp =
    buf.toString('ascii', 0, 4) === 'RIFF' &&
    buf.toString('ascii', 8, 12) === 'WEBP';

  if (!isJpeg && !isPng && !isWebp) {
    throw new AppError(
      400,
      'INVALID_IMAGE_SIGNATURE',
      'File signature does not match a valid JPEG, PNG, or WebP image.'
    );
  }
}

/**
 * Releases the in-memory image buffer immediately after ephemeral Gemini processing.
 */
export function discardUploadedFileBuffer(file) {
  if (!file) return;
  file.buffer = null;
  delete file.buffer;
}
