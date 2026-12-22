import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

const serviceAccountRaw = process.env['FIREBASE_SERVICE_ACCOUNT_JSON'];
const projectId = process.env['FIREBASE_PROJECT_ID'] || process.env['VITE_FIREBASE_PROJECT_ID'];

function createAdminApp() {
  if (getApps().length) return getApp();
  if (serviceAccountRaw) {
    try {
      return initializeApp({ credential: cert(JSON.parse(serviceAccountRaw)) });
    } catch (err) {
      console.error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON, falling back to projectId:', err);
    }
  }
  return initializeApp(projectId ? { projectId } : {});
}

const adminApp = createAdminApp();

export const adminAuth = getAuth(adminApp);
