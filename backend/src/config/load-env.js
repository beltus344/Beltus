import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Resolve .env from this backend package, independent of the shell's cwd.
export const backendEnvPath = fileURLToPath(new URL('../../.env', import.meta.url));
dotenv.config({ path: backendEnvPath, quiet: true });
