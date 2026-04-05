import { initializeApp } from 'firebase/app';
import { getDatabase } from 'firebase/database';

// Replace this with your Firebase config from Firebase Console
// Project Settings -> Your apps -> Config
const firebaseConfig = {
  apiKey: "AIzaSyCalqzMPHcwVgYOIcJaAqHA3gF6qZzTPss",
  authDomain: "add-project-4effc.firebaseapp.com",
  databaseURL: "https://add-project-4effc-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "add-project-4effc",
  storageBucket: "add-project-4effc.firebasestorage.app",
  messagingSenderId: "536178110035",
  appId: "1:536178110035:web:9ee6451e2ed5897ebde0a6",
};

const app = initializeApp(firebaseConfig);
export const db = getDatabase(app);
