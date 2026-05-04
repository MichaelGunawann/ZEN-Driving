import firestore from '@react-native-firebase/firestore';
import auth from '@react-native-firebase/auth';
import { DriveSession, EmergencyContact, UserProfile } from '../../hooks/useStore';

export const signUp = async (email: string, password: string, name: string) => {
  const cred = await auth().createUserWithEmailAndPassword(email, password);
  const driverID = 'ZD-' + Math.random().toString(36).substring(2, 8).toUpperCase();
  const profile: UserProfile = { uid: cred.user.uid, name, email, driverID, photoURL: null, vehicle: '', totalScore: 0, totalTrips: 0 };
  await firestore().collection('users').doc(cred.user.uid).set(profile);
  return profile;
};

export const signIn = (email: string, password: string) =>
  auth().signInWithEmailAndPassword(email, password);

export const signOut = () => auth().signOut();

export const onAuthChange = (cb: (user: any) => void) =>
  auth().onAuthStateChanged(cb);

export const getProfile = async (uid: string): Promise<UserProfile | null> => {
  const doc = await firestore().collection('users').doc(uid).get();
  return doc.exists ? (doc.data() as UserProfile) : null;
};

export const updateProfile = (uid: string, data: Partial<UserProfile>) =>
  firestore().collection('users').doc(uid).update(data);

export const saveDriveSession = async (uid: string, session: DriveSession) => {
  const ref = firestore().collection('users').doc(uid).collection('sessions').doc();
  await ref.set({ ...session, endTime: Date.now(), date: new Date().toISOString() });
  await firestore().collection('users').doc(uid).update({
    totalTrips: firestore.FieldValue.increment(1),
    totalScore: firestore.FieldValue.increment(session.score),
  });
  return ref.id;
};

export const getDriveSessions = async (uid: string) => {
  const snap = await firestore().collection('users').doc(uid).collection('sessions').orderBy('date', 'desc').limit(50).get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};

export const saveEmergencyContacts = (uid: string, contacts: EmergencyContact[]) =>
  firestore().collection('users').doc(uid).update({ emergencyContacts: contacts });

export const getEmergencyContacts = async (uid: string): Promise<EmergencyContact[]> => {
  const doc = await firestore().collection('users').doc(uid).get();
  return (doc.data()?.emergencyContacts as EmergencyContact[]) ?? [];
};

export const getLeaderboard = async (limit = 20) => {
  const snap = await firestore().collection('users').orderBy('totalScore', 'desc').limit(limit).get();
  return snap.docs.map((d, i) => ({ rank: i + 1, ...d.data() }));
};

export const getFriendsLeaderboard = async (uid: string) => {
  const doc = await firestore().collection('users').doc(uid).get();
  const friendUIDs: string[] = doc.data()?.friends ?? [];
  if (!friendUIDs.length) return [];
  const snap = await firestore().collection('users').where(firestore.FieldPath.documentId(), 'in', [...friendUIDs, uid]).get();
  return snap.docs.map((d) => d.data() as UserProfile).sort((a, b) => b.totalScore - a.totalScore).map((u, i) => ({ ...u, rank: i + 1 }));
};

export const addFriendByDriverID = async (myUID: string, driverID: string) => {
  const snap = await firestore().collection('users').where('driverID', '==', driverID).limit(1).get();
  if (snap.empty) throw new Error('Driver ID not found');
  const friendUID = snap.docs[0].id;
  await firestore().collection('users').doc(myUID).update({ friends: firestore.FieldValue.arrayUnion(friendUID) });
  return snap.docs[0].data() as UserProfile;
};
