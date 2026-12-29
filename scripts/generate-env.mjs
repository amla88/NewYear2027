import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const targetDir = resolve(process.cwd(), 'src/environments');
mkdirSync(targetDir, { recursive: true });

const env = {
  production: true,
  appName: process.env.APP_NAME || 'Réveillon 2027',
  partyTargetDate: process.env.PARTY_TARGET_DATE || '2027-01-01T00:00:00+01:00',
  adminPin: process.env.ADMIN_PIN || '2027',
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
};

const content = `// Généré automatiquement par scripts/generate-env.mjs
import type { AppEnvironment } from './environment.model';

export const environment: AppEnvironment = ${JSON.stringify(env, null, 2)};
`;

writeFileSync(resolve(targetDir, 'environment.prod.ts'), content, 'utf8');
console.log(
  env.supabaseUrl && env.supabaseAnonKey
    ? 'environment.prod.ts généré avec Supabase configuré.'
    : 'Attention : SUPABASE_URL ou SUPABASE_ANON_KEY manquant (mode démo local actif).'
);
