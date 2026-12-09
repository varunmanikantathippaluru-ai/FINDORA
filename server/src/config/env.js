import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const resolvedFilename =
  typeof __filename !== 'undefined'
    ? __filename
    : import.meta?.url
      ? fileURLToPath(import.meta.url)
      : path.join(process.cwd(), 'server', 'src', 'config', 'env.js');
const resolvedDirname =
  typeof __dirname !== 'undefined' ? __dirname : path.dirname(resolvedFilename);
const projectRoot = path.resolve(resolvedDirname, '../../../');

// Load cwd .env (e.g., server/.env) and project root .env without overriding real environment variables
dotenv.config();
dotenv.config({ path: path.join(projectRoot, '.env') });

export function isServerlessRuntime() {
  return Boolean(
    process.env.NETLIFY ||
      process.env.AWS_LAMBDA_FUNCTION_NAME ||
      process.env.LAMBDA_TASK_ROOT ||
      process.env.SERVERLESS
  );
}

// Resolve relative GOOGLE_APPLICATION_CREDENTIALS against project root when running via --prefix server
const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
if (gac && !path.isAbsolute(gac) && !fs.existsSync(gac)) {
  const fromRoot = path.resolve(projectRoot, gac);
  if (fs.existsSync(fromRoot)) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = fromRoot;
  }
}
