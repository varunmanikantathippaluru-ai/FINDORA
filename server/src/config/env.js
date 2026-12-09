import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '../../../');

// Load cwd .env (e.g., server/.env) and project root .env without overriding real environment variables
dotenv.config();
dotenv.config({ path: path.join(projectRoot, '.env') });

// Resolve relative GOOGLE_APPLICATION_CREDENTIALS against project root when running via --prefix server
const gac = process.env.GOOGLE_APPLICATION_CREDENTIALS?.trim();
if (gac && !path.isAbsolute(gac) && !fs.existsSync(gac)) {
  const fromRoot = path.resolve(projectRoot, gac);
  if (fs.existsSync(fromRoot)) {
    process.env.GOOGLE_APPLICATION_CREDENTIALS = fromRoot;
  }
}
