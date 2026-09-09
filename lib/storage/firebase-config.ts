// Firebase web configuration is public. Access is protected by Firebase Auth + firestore.rules.
export const firebaseConfig = {
  projectId: 'dailyrota',
  appId: '1:492201662618:web:44548de590775b5eec2723',
  apiKey: 'AIzaSyB3d9gnRY7J0sHaiArlgeJM046jdm2ONSA',
  authDomain: 'dailyrota.firebaseapp.com',
  messagingSenderId: '492201662618',
  appCheckSiteKey:
    (typeof process !== 'undefined' &&
      process.env?.NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_KEY) ||
    '6LebpLEtAAAAAEgjF2fWC_WgVBA8AN3KhP3azQhU',
};
