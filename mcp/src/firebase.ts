import { readFileSync } from 'node:fs';
import { initializeApp, cert, applicationDefault, type App } from 'firebase-admin/app';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

/** Plannie's Firebase project (see src/firebase.ts of the app). */
export const DEFAULT_PROJECT_ID = 'studio-3767863186-8398d';

export function connectFirestore(env: NodeJS.ProcessEnv = process.env): Firestore {
  const projectId = env.PLANNIE_PROJECT_ID || DEFAULT_PROJECT_ID;
  let app: App;
  if (env.FIRESTORE_EMULATOR_HOST) {
    app = initializeApp({ projectId }, `plannie-${Date.now()}`);
  } else {
    const keyPath = env.PLANNIE_SERVICE_ACCOUNT;
    if (!keyPath && !env.GOOGLE_APPLICATION_CREDENTIALS) {
      throw new Error(
        'Chybí přístup k Firebase. Nastav PLANNIE_SERVICE_ACCOUNT na cestu k JSON klíči servisního účtu ' +
        '(Firebase konzole → Nastavení projektu → Servisní účty → Vygenerovat nový soukromý klíč).',
      );
    }
    let credential;
    try {
      credential = keyPath ? cert(JSON.parse(readFileSync(keyPath, 'utf8'))) : applicationDefault();
    } catch (e) {
      throw new Error(`Nepodařilo se načíst klíč servisního účtu (${keyPath}): ${(e as Error).message}`);
    }
    app = initializeApp({ credential, projectId });
  }
  return getFirestore(app);
}
