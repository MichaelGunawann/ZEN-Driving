import auth from '@react-native-firebase/auth';
import firestore from '@react-native-firebase/firestore';

// ─── Auth ─────────────────────────────────────────────────────────────────────

export async function registerUser(email: string, password: string) {
  const cred = await auth().createUserWithEmailAndPassword(email, password);
  return cred.user;
}

export async function loginUser(email: string, password: string) {
  const cred = await auth().signInWithEmailAndPassword(email, password);
  return cred.user;
}

export async function resetPassword(email: string) {
  await auth().sendPasswordResetEmail(email.trim());
}

export async function signOut() {
  await auth().signOut();
}

export function onAuthChange(callback: (user: any) => void) {
  return auth().onAuthStateChanged(callback);
}

// ─── Profile ──────────────────────────────────────────────────────────────────

export async function createProfile(profile: Record<string, any>) {
  await firestore()
    .collection('users')
    .doc(profile.uid)
    .set({
      ...profile,
      createdAt: firestore.FieldValue.serverTimestamp(),
    });
  await syncUserMirrors(profile.uid, profile, true);
}

export async function getProfile(uid: string): Promise<any> {
  const doc = await firestore().collection('users').doc(uid).get();
  if (doc.exists) return { uid, ...doc.data() };
  return null;
}

export async function updateProfile(uid: string, data: Record<string, any>) {
  await firestore().collection('users').doc(uid).update({
    ...data,
    updatedAt: firestore.FieldValue.serverTimestamp(),
  });
  await syncUserMirrors(uid, data);
}

// ─── Drive sessions ───────────────────────────────────────────────────────────

export async function saveDriveSession(uid: string, session: Record<string, any>) {
  const userRef = firestore().collection('users').doc(uid);
  const drivesRef = userRef.collection('drives');
  const driveRef = session.sessionId ? drivesRef.doc(String(session.sessionId)) : drivesRef.doc();
  let saved = false;
  let aggregatePatch: Record<string, any> | null = null;

  await firestore().runTransaction(async (transaction) => {
    const existing = await transaction.get(driveRef);
    if (existing.exists) return;
    const userSnap = await transaction.get(userRef);
    const userData = userSnap.data() ?? {};
    const driveId = driveRef.id;
    const recent = Array.isArray(userData.recentDriveHistory) ? userData.recentDriveHistory : [];
    const recentEntry = {
      id: driveId,
      date: session.date ?? new Date().toISOString(),
      score: session.score ?? 0,
      distance: session.distance ?? 0,
        speedingEvents: session.speedingEvents ?? 0,
        aggressiveEvents: session.aggressiveEvents ?? 0,
      };
    aggregatePatch = {
      totalTrips: firestore.FieldValue.increment(1),
      totalScore: firestore.FieldValue.increment(session.score ?? 0),
      totalDistanceKm: firestore.FieldValue.increment(session.distance ?? 0),
      totalSpeedingEvents: firestore.FieldValue.increment(session.speedingEvents ?? 0),
      totalAggressiveEvents: firestore.FieldValue.increment(session.aggressiveEvents ?? 0),
      recentDriveHistory: [
        recentEntry,
        ...recent.filter((item: any) => item?.id !== driveId),
      ].slice(0, 12),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    };

    transaction.set(driveRef, {
      ...session,
      createdAt: firestore.FieldValue.serverTimestamp(),
    });
    transaction.set(
      userRef,
      {
        ...aggregatePatch,
      },
      { merge: true },
    );
    saved = true;
  });

  if (saved && aggregatePatch) {
    await Promise.all([
      firestore().collection('publicUsers').doc(uid).set(aggregatePatch, { merge: true }).catch(() => {}),
      firestore().collection('privateUsers').doc(uid).set(aggregatePatch, { merge: true }).catch(() => {}),
    ]);
  }

  return saved;
}

export async function getDriveSessions(uid: string, limit = 1000) {
  const snap = await firestore()
    .collection('users')
    .doc(uid)
    .collection('drives')
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

// ─── Vehicle check ────────────────────────────────────────────────────────────

export async function saveVehicleCheck(
  uid: string,
  answers: Record<string, boolean | null>,
  pointsEarned: number,
  vehicle?: { id: string; name: string; plateNumber?: string },
) {
  const checkedAtIso = new Date().toISOString();
  const userRef = firestore().collection('users').doc(uid);
  const checkRef = vehicle?.id
    ? userRef.collection('vehicles').doc(vehicle.id).collection('checks').doc()
    : userRef.collection('vehicleChecks').doc();
  const buildUserUpdate = (currentVehicles: any[] | null = null) => {
    const userUpdate: Record<string, any> = {
      totalScore: firestore.FieldValue.increment(pointsEarned),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    };

    if (vehicle?.id && Array.isArray(currentVehicles)) {
      userUpdate.vehicles = currentVehicles.map((item: any) =>
        item?.id === vehicle.id
          ? {
              ...item,
              lastVehicleCheckAt: checkedAtIso,
              lastVehicleCheckScore: pointsEarned,
              ...(answers.tires === true
                ? {
                    lastTirePressureCheckAt: checkedAtIso.slice(0, 10),
                    distanceSinceTireCheckKm: 0,
                  }
                : {}),
            }
          : item,
      );
    } else {
      userUpdate.lastVehicleCheck = checkedAtIso;
    }

    userUpdate.lastVehicleCheckSummary = {
      answers,
      pointsEarned,
      vehicle: vehicle ?? null,
      checkedAtIso,
    };

    return userUpdate;
  };

  try {
    await firestore().runTransaction(async (transaction) => {
      const userSnap = vehicle?.id ? await transaction.get(userRef) : null;
      const currentVehicles = userSnap?.exists && Array.isArray(userSnap.data()?.vehicles)
        ? userSnap.data()?.vehicles
        : null;

      transaction.set(checkRef, {
        answers,
        pointsEarned,
        vehicle: vehicle ?? null,
        checkedAtIso,
        checkedAt: firestore.FieldValue.serverTimestamp(),
      });

      transaction.set(userRef, buildUserUpdate(currentVehicles), { merge: true });
    });
  } catch (error: any) {
    if (!isPermissionDenied(error)) throw error;
    const userSnap = await userRef.get();
    const currentVehicles = userSnap.exists && Array.isArray(userSnap.data()?.vehicles)
      ? userSnap.data()?.vehicles
      : null;
    await userRef.set(buildUserUpdate(currentVehicles), { merge: true });
  }

  return checkedAtIso;
}

// ─── Emergency contacts ───────────────────────────────────────────────────────

export async function saveEmergencyContacts(
  uid: string,
  contacts: Record<string, any>[],
) {
  await firestore().collection('users').doc(uid).update({ emergencyContacts: contacts });
}

// ─── Leaderboard ──────────────────────────────────────────────────────────────

// export async function getLeaderboard(limit = 50) {
//   const snap = await firestore()
//     .collection('users')
//     .orderBy('totalScore', 'desc')
//     .limit(limit)
//     .get();
//   return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
// }

export async function getLeaderboard(limitCount = 50) {
  let snap;
  try {
    snap = await firestore()
      .collection('publicUsers')
      .orderBy('totalScore', 'desc')
      .limit(limitCount)
      .get();
    if (snap.empty) {
      snap = await firestore()
        .collection('users')
        .orderBy('totalScore', 'desc')
        .limit(limitCount)
        .get();
    }
  } catch {
    snap = await firestore()
      .collection('users')
      .orderBy('totalScore', 'desc')
      .limit(limitCount)
      .get();
  }

  const entries = snap.docs.map((doc, index) => {
    const d = doc.data();

    return {
      uid: doc.id,
      rank: index + 1,
      name: d.name ?? 'Unknown',
      driverID: d.driverID ?? '',
      photoURL: d.photoURL ?? undefined,
      hideGlobalProfile: d.hideGlobalProfile ?? false,
      hideFriendProfile: d.hideFriendProfile ?? false,
      totalScore: d.totalScore ?? 0,
      totalTrips: d.totalTrips ?? 0,
      totalDistanceKm: d.totalDistanceKm ?? 0,
      totalSpeedingEvents: d.totalSpeedingEvents ?? 0,
      totalAggressiveEvents: d.totalAggressiveEvents ?? 0,
      recentDriveHistory: Array.isArray(d.recentDriveHistory) ? d.recentDriveHistory : [],
    };
  });

  return entries;
}

export type FriendProfile = {
  uid: string;
  name: string;
  driverID: string;
  photoURL?: string;
  hideGlobalProfile?: boolean;
  hideFriendProfile?: boolean;
  totalScore?: number;
  totalTrips?: number;
  totalDistanceKm?: number;
  totalSpeedingEvents?: number;
  totalAggressiveEvents?: number;
  recentDriveHistory?: any[];
  publicAchievementBadges?: string[];
};

export type FriendRequestItem = FriendProfile & {
  requestId: string;
  requesterUid: string;
  targetUid: string;
  direction: 'incoming' | 'outgoing';
};

export type FriendRequestHistoryItem = FriendProfile & {
  requestId: string;
  status: string;
  direction: 'incoming' | 'outgoing';
  updatedAt?: number;
};

export type DrivePeriodStats = {
  totalTrips: number;
  totalScore: number;
  totalDistanceKm: number;
  totalSpeedingEvents: number;
  totalAggressiveEvents: number;
  recentDriveHistory: any[];
};

export type FriendRequestResult = {
  status: 'pending' | 'pending-local' | 'accepted' | 'already-friends';
  name: string;
  uid?: string;
  driverID?: string;
  photoURL?: string;
};

function asStringArray(value: any): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function chunkIds(ids: string[], size = 10) {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += size) chunks.push(ids.slice(i, i + size));
  return chunks;
}

function isPermissionDenied(error: any) {
  const message = String(error?.message ?? error?.code ?? '').toLowerCase();
  return message.includes('permission') || message.includes('denied');
}

function requestDocId(requesterUid: string, targetUid: string) {
  return `${requesterUid}_${targetUid}`;
}

function timestampMillis(value: any) {
  if (!value) return 0;
  if (typeof value === 'number') return value;
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (typeof value === 'string') {
    const parsed = new Date(value).getTime();
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
}

function compactObject(value: Record<string, any>) {
  return Object.entries(value).reduce<Record<string, any>>((acc, [key, item]) => {
    if (item !== undefined) acc[key] = item;
    return acc;
  }, {});
}

function publicUserPatch(uid: string, data: Record<string, any>, includeDefaults = false) {
  return compactObject({
    uid,
    name: includeDefaults ? data.name ?? 'Driver' : data.name,
    driverID: includeDefaults ? data.driverID ?? '' : data.driverID,
    photoURL: Object.prototype.hasOwnProperty.call(data, 'photoURL') ? data.photoURL ?? null : undefined,
    hideGlobalProfile: includeDefaults ? data.hideGlobalProfile ?? false : data.hideGlobalProfile,
    hideFriendProfile: includeDefaults ? data.hideFriendProfile ?? false : data.hideFriendProfile,
    totalScore: includeDefaults ? data.totalScore ?? 0 : data.totalScore,
    totalTrips: includeDefaults ? data.totalTrips ?? 0 : data.totalTrips,
    totalDistanceKm: includeDefaults ? data.totalDistanceKm ?? 0 : data.totalDistanceKm,
    totalSpeedingEvents: includeDefaults ? data.totalSpeedingEvents ?? 0 : data.totalSpeedingEvents,
    totalAggressiveEvents: includeDefaults ? data.totalAggressiveEvents ?? 0 : data.totalAggressiveEvents,
    recentDriveHistory: Array.isArray(data.recentDriveHistory) ? data.recentDriveHistory : undefined,
    publicAchievementBadges: Array.isArray(data.publicAchievementBadges) ? data.publicAchievementBadges.slice(0, 3) : undefined,
    demoDataEnabled: data.demoDataEnabled,
    demoDataVersion: data.demoDataVersion,
    updatedAt: firestore.FieldValue.serverTimestamp(),
  });
}

async function syncPublicUser(uid: string, data: Record<string, any>, includeDefaults = false) {
  const patch = publicUserPatch(uid, data, includeDefaults);
  if (Object.keys(patch).length <= 2 && patch.uid && patch.updatedAt) return;
  await firestore().collection('publicUsers').doc(uid).set(patch, { merge: true }).catch(() => {});
}

async function syncPrivateUser(uid: string, data: Record<string, any>, includeDefaults = false) {
  await firestore()
    .collection('privateUsers')
    .doc(uid)
    .set(compactObject({
      ...(includeDefaults ? { uid } : {}),
      ...data,
      updatedAt: firestore.FieldValue.serverTimestamp(),
    }), { merge: true })
    .catch(() => {});
}

async function syncUserMirrors(uid: string, data: Record<string, any>, includeDefaults = false) {
  await Promise.all([
    syncPublicUser(uid, data, includeDefaults),
    syncPrivateUser(uid, data, includeDefaults),
  ]);
}

function publicProfileFromUserDoc(doc: any): FriendProfile {
  const data = doc.data();
  return {
    uid: doc.id,
    name: data.name ?? 'Friend',
    driverID: data.driverID ?? '',
    photoURL: data.photoURL ?? undefined,
    hideGlobalProfile: data.hideGlobalProfile ?? false,
    hideFriendProfile: data.hideFriendProfile ?? false,
    totalScore: data.totalScore ?? 0,
    totalTrips: data.totalTrips ?? 0,
    totalDistanceKm: data.totalDistanceKm ?? 0,
    totalSpeedingEvents: data.totalSpeedingEvents ?? 0,
    totalAggressiveEvents: data.totalAggressiveEvents ?? 0,
    recentDriveHistory: Array.isArray(data.recentDriveHistory) ? data.recentDriveHistory : [],
    publicAchievementBadges: Array.isArray(data.publicAchievementBadges) ? data.publicAchievementBadges.slice(0, 3) : [],
  };
}

export async function getProfilesByUids(uids: string[]): Promise<FriendProfile[]> {
  const ids = Array.from(new Set(uids.filter(Boolean)));
  if (ids.length === 0) return [];

  const profilesByUid = new Map<string, FriendProfile>();
  for (const chunk of chunkIds(ids)) {
    try {
      const publicSnap = await firestore()
        .collection('publicUsers')
        .where(firestore.FieldPath.documentId(), 'in', chunk)
        .get();
      publicSnap.forEach((doc) => {
        profilesByUid.set(doc.id, publicProfileFromUserDoc(doc));
      });
    } catch {}

    const missing = chunk.filter((id) => !profilesByUid.has(id));
    if (missing.length > 0) {
      const snap = await firestore()
        .collection('users')
        .where(firestore.FieldPath.documentId(), 'in', missing)
        .get();
      snap.forEach((doc) => {
        profilesByUid.set(doc.id, publicProfileFromUserDoc(doc));
      });
    }
  }

  const order = new Map(ids.map((id, index) => [id, index]));
  return Array.from(profilesByUid.values())
    .sort((a, b) => (order.get(a.uid) ?? 0) - (order.get(b.uid) ?? 0));
}

async function getFriendRequestState(uid: string) {
  const accepted = new Set<string>();
  const inactive = new Set<string>();
  const readQuery = async (field: 'requesterUid' | 'targetUid') => {
    const snap = await firestore()
      .collection('friendRequests')
      .where(field, '==', uid)
      .get();
    snap.docs.forEach((doc) => {
      const data = doc.data();
      const otherUid = field === 'requesterUid' ? data.targetUid : data.requesterUid;
      if (!otherUid || typeof otherUid !== 'string') return;
      if (data.status === 'accepted') accepted.add(otherUid);
      if (['cancelled', 'declined', 'removed'].includes(data.status)) inactive.add(otherUid);
    });
  };

  await readQuery('requesterUid');
  await readQuery('targetUid');
  inactive.forEach((id) => accepted.delete(id));
  return { accepted, inactive };
}

export async function getFriendsLeaderboard(uid: string) {
  const friends = await getMutualFriendUids(uid);
  const allUids = Array.from(new Set([uid, ...friends].filter(Boolean)));
  if (allUids.length === 0) return [];

  const entries = (await getProfilesByUids(allUids)).map((profile) => ({
    ...profile,
    rank: 0,
    totalScore: profile.totalScore ?? 0,
    totalTrips: profile.totalTrips ?? 0,
    totalDistanceKm: profile.totalDistanceKm ?? 0,
    totalSpeedingEvents: profile.totalSpeedingEvents ?? 0,
    totalAggressiveEvents: profile.totalAggressiveEvents ?? 0,
    recentDriveHistory: Array.isArray(profile.recentDriveHistory) ? profile.recentDriveHistory : [],
  }));

  entries.sort((a, b) => b.totalScore - a.totalScore);
  entries.forEach((entry, index) => { entry.rank = index + 1; });
  return entries;
}

export async function sendFriendRequestByDriverID(
  uid: string,
  driverID: string,
): Promise<FriendRequestResult> {
  const normalizedDriverID = driverID.trim().toUpperCase();
  let snap;
  try {
    snap = await firestore()
      .collection('publicUsers')
      .where('driverID', '==', normalizedDriverID)
      .limit(1)
      .get();
    if (snap.empty) {
      snap = await firestore()
        .collection('users')
        .where('driverID', '==', normalizedDriverID)
        .limit(1)
        .get();
    }
  } catch {
    snap = await firestore()
      .collection('users')
      .where('driverID', '==', normalizedDriverID)
      .limit(1)
      .get();
  }

  if (snap.empty) throw new Error('Driver ID not found');

  const friendDoc = snap.docs[0];
  const friendUid = friendDoc.id;
  if (friendUid === uid) throw new Error('You cannot add yourself.');

  const userRef = firestore().collection('users').doc(uid);
  const friendData = friendDoc.data();
  const friendName = friendData.name ?? 'Friend';
  const userSnap = await userRef.get();
  const userData = userSnap.data() ?? {};
  const friends = asStringArray(userData.friends);
  if (friends.includes(friendUid)) return { status: 'already-friends', name: friendName, uid: friendUid, driverID: friendData.driverID ?? '', photoURL: friendData.photoURL ?? undefined };

  const ownProfile = {
    uid,
    name: userData.name ?? 'Driver',
    driverID: userData.driverID ?? '',
    photoURL: userData.photoURL ?? null,
  };
  const targetProfile = {
    uid: friendUid,
    name: friendName,
    driverID: friendData.driverID ?? '',
    photoURL: friendData.photoURL ?? null,
  };
  const requestRef = firestore().collection('friendRequests').doc(requestDocId(uid, friendUid));
  const reverseRef = firestore().collection('friendRequests').doc(requestDocId(friendUid, uid));
  const requesterUpdate = {
    outgoingFriendRequests: firestore.FieldValue.arrayUnion(friendUid),
    [`friendRequestProfiles.${friendUid}`]: targetProfile,
    [`friendRequestDecisions.${friendUid}`]: firestore.FieldValue.delete(),
    updatedAt: firestore.FieldValue.serverTimestamp(),
  };
  let reversePending = false;
  try {
    const reverseSnap = await reverseRef.get();
    reversePending = !!(reverseSnap.exists && reverseSnap.data()?.status === 'pending');
  } catch {}

  if (reversePending) {
    try {
      await reverseRef.set({
        status: 'accepted',
        acceptedAt: firestore.FieldValue.serverTimestamp(),
        updatedAt: firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      await userRef.set({
        friends: firestore.FieldValue.arrayUnion(friendUid),
        incomingFriendRequests: firestore.FieldValue.arrayRemove(friendUid),
        outgoingFriendRequests: firestore.FieldValue.arrayRemove(friendUid),
        [`friendRequestProfiles.${friendUid}`]: firestore.FieldValue.delete(),
        [`friendRequestDecisions.${friendUid}`]: 'accepted',
        updatedAt: firestore.FieldValue.serverTimestamp(),
      }, { merge: true });
      return { status: 'accepted', name: friendName, uid: friendUid, driverID: friendData.driverID ?? '', photoURL: friendData.photoURL ?? undefined };
    } catch (error: any) {
      if (!isPermissionDenied(error)) throw error;
      throw error;
    }
  }

  const existingRequest = await requestRef.get().catch(() => null);
  if (existingRequest?.exists) {
    const status = existingRequest.data()?.status;
    if (status === 'accepted') {
      return { status: 'accepted', name: friendName, uid: friendUid, driverID: friendData.driverID ?? '', photoURL: friendData.photoURL ?? undefined };
    }
    if (status === 'pending') {
      await userRef.set(requesterUpdate, { merge: true }).catch(() => {});
      return { status: 'pending', name: friendName, uid: friendUid, driverID: friendData.driverID ?? '', photoURL: friendData.photoURL ?? undefined };
    }
    await requestRef.set({
      status: 'pending',
      updatedAt: firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  } else {
    await requestRef.set({
      requesterUid: uid,
      targetUid: friendUid,
      requester: ownProfile,
      target: targetProfile,
      status: 'pending',
      createdAt: firestore.FieldValue.serverTimestamp(),
      updatedAt: firestore.FieldValue.serverTimestamp(),
    });
  }
  await userRef.set(requesterUpdate, { merge: true }).catch(() => {});
  return { status: 'pending', name: friendName, uid: friendUid, driverID: friendData.driverID ?? '', photoURL: friendData.photoURL ?? undefined };
}

export async function getIncomingFriendRequests(uid: string): Promise<FriendRequestItem[]> {
  const requests: FriendRequestItem[] = [];
  const selfSnap = await firestore().collection('users').doc(uid).get().catch(() => null);
  const selfData = selfSnap?.data?.() ?? {};
  const selfFriends = new Set(asStringArray(selfData.friends));
  let requestDocsLoaded = false;
  try {
    const snap = await firestore()
      .collection('friendRequests')
      .where('targetUid', '==', uid)
      .get();
    requestDocsLoaded = true;
    requests.push(...snap.docs.map((doc) => {
      const data = doc.data();
      const requester = data.requester ?? {};
      if (data.status !== 'pending') return null;
      if (selfFriends.has(data.requesterUid)) return null;
      return {
        requestId: doc.id,
        requesterUid: data.requesterUid,
        targetUid: data.targetUid,
        direction: 'incoming' as const,
        uid: data.requesterUid,
        name: requester.name ?? 'Friend',
        driverID: requester.driverID ?? '',
        photoURL: requester.photoURL ?? undefined,
      };
    }).filter(Boolean) as FriendRequestItem[]);
  } catch {}

  if (requestDocsLoaded) return requests;

  const profileMap = selfData.friendRequestProfiles && typeof selfData.friendRequestProfiles === 'object'
    ? selfData.friendRequestProfiles
    : {};
  asStringArray(selfData.incomingFriendRequests).forEach((requesterUid) => {
    if (requests.some((item) => item.uid === requesterUid)) return;
    if (selfFriends.has(requesterUid)) return;
    const profile = profileMap[requesterUid] ?? {};
    requests.push({
      uid: requesterUid,
      requestId: requestDocId(requesterUid, uid),
      requesterUid,
      targetUid: uid,
      direction: 'incoming',
      name: profile.name ?? 'Friend',
      driverID: profile.driverID ?? '',
      photoURL: profile.photoURL ?? undefined,
    });
  });

  return requests;
}

export async function getOutgoingFriendRequests(uid: string): Promise<FriendRequestItem[]> {
  const requests: FriendRequestItem[] = [];
  const selfSnap = await firestore().collection('users').doc(uid).get().catch(() => null);
  const selfData = selfSnap?.data?.() ?? {};
  const selfFriends = new Set(asStringArray(selfData.friends));
  let requestDocsLoaded = false;
  try {
    const snap = await firestore()
      .collection('friendRequests')
      .where('requesterUid', '==', uid)
      .get();
    requestDocsLoaded = true;
    for (const doc of snap.docs) {
      const data = doc.data();
      if (data.status !== 'pending') continue;
      const target = data.target ?? {};
      if (selfFriends.has(data.targetUid)) continue;
      requests.push({
        requestId: doc.id,
        requesterUid: data.requesterUid,
        targetUid: data.targetUid,
        direction: 'outgoing',
        uid: data.targetUid,
        name: target.name ?? 'Friend',
        driverID: target.driverID ?? '',
        photoURL: target.photoURL ?? undefined,
      });
    }
  } catch {}

  if (requestDocsLoaded) return requests;

  try {
    const outgoing = asStringArray(selfData.outgoingFriendRequests);
    const missingIds = outgoing.filter((targetUid) =>
      !selfFriends.has(targetUid) && !requests.some((item) => item.uid === targetUid));
    const profiles = await getProfilesByUids(missingIds);
    for (const profile of profiles) {
      const profileSnap = await firestore().collection('users').doc(profile.uid).get().catch(() => null);
      if (asStringArray(profileSnap?.data?.()?.friends).includes(uid)) continue;
      requests.push({
        ...profile,
        requestId: requestDocId(uid, profile.uid),
        requesterUid: uid,
        targetUid: profile.uid,
        direction: 'outgoing',
      });
    }
  } catch {}

  const profileMap = selfData.friendRequestProfiles && typeof selfData.friendRequestProfiles === 'object'
    ? selfData.friendRequestProfiles
    : {};
  asStringArray(selfData.outgoingFriendRequests).forEach((targetUid) => {
    if (requests.some((item) => item.uid === targetUid)) return;
    if (selfFriends.has(targetUid)) return;
    const profile = profileMap[targetUid] ?? {};
    requests.push({
      uid: targetUid,
      requestId: requestDocId(uid, targetUid),
      requesterUid: uid,
      targetUid,
      direction: 'outgoing',
      name: profile.name ?? 'Friend',
      driverID: profile.driverID ?? '',
      photoURL: profile.photoURL ?? undefined,
    });
  });

  return requests;
}

export async function getFriendRequestHistory(uid: string): Promise<FriendRequestHistoryItem[]> {
  const items: FriendRequestHistoryItem[] = [];
  const readQuery = async (field: 'requesterUid' | 'targetUid', direction: 'incoming' | 'outgoing') => {
    const snap = await firestore()
      .collection('friendRequests')
      .where(field, '==', uid)
      .get();
    snap.docs.forEach((doc) => {
      const data = doc.data();
      const profile = direction === 'outgoing' ? data.target ?? {} : data.requester ?? {};
      items.push({
        requestId: doc.id,
        uid: direction === 'outgoing' ? data.targetUid : data.requesterUid,
        name: profile.name ?? 'Friend',
        driverID: profile.driverID ?? '',
        photoURL: profile.photoURL ?? undefined,
        status: data.status ?? 'pending',
        direction,
        updatedAt: timestampMillis(data.updatedAt) || timestampMillis(data.createdAt),
      });
    });
  };

  try {
    await readQuery('requesterUid', 'outgoing');
    await readQuery('targetUid', 'incoming');
  } catch {
    return [];
  }

  return items
    .filter((item, index, all) => all.findIndex((next) => next.requestId === item.requestId) === index)
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
    .slice(0, 20);
}

export async function getDrivePeriodStats(uid: string, days: number): Promise<DrivePeriodStats> {
  const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
  const snap = await firestore()
    .collection('users')
    .doc(uid)
    .collection('drives')
    .limit(200)
    .get();
  const rows = snap.docs
    .map((doc) => {
      const data = doc.data();
      const time = timestampMillis(data.createdAt) || timestampMillis(data.date);
      return { id: doc.id, time, ...data };
    })
    .filter((item: any) => item.time >= cutoff)
    .sort((a: any, b: any) => b.time - a.time);

  return rows.reduce<DrivePeriodStats>((acc, item: any) => ({
    totalTrips: acc.totalTrips + 1,
    totalScore: acc.totalScore + (item.score ?? 0),
    totalDistanceKm: acc.totalDistanceKm + (item.distance ?? 0),
    totalSpeedingEvents: acc.totalSpeedingEvents + (item.speedingEvents ?? 0),
    totalAggressiveEvents: acc.totalAggressiveEvents + (item.aggressiveEvents ?? 0),
    recentDriveHistory: [
      ...acc.recentDriveHistory,
      {
        id: item.id,
        date: item.date ?? new Date(item.time || Date.now()).toISOString(),
        score: item.score ?? 0,
        distance: item.distance ?? 0,
        speedingEvents: item.speedingEvents ?? 0,
        aggressiveEvents: item.aggressiveEvents ?? 0,
      },
    ].slice(0, 12),
  }), {
    totalTrips: 0,
    totalScore: 0,
    totalDistanceKm: 0,
    totalSpeedingEvents: 0,
    totalAggressiveEvents: 0,
    recentDriveHistory: [],
  });
}

export async function acceptFriendRequest(uid: string, requesterUid: string, requestId?: string) {
  const userRef = firestore().collection('users').doc(uid);
  const resolvedRequestId = requestId ?? requestDocId(requesterUid, uid);
  await firestore().collection('friendRequests').doc(resolvedRequestId).set({
    status: 'accepted',
    acceptedAt: firestore.FieldValue.serverTimestamp(),
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  await userRef.set({
    friends: firestore.FieldValue.arrayUnion(requesterUid),
    incomingFriendRequests: firestore.FieldValue.arrayRemove(requesterUid),
    outgoingFriendRequests: firestore.FieldValue.arrayRemove(requesterUid),
    [`friendRequestProfiles.${requesterUid}`]: firestore.FieldValue.delete(),
    [`friendRequestDecisions.${requesterUid}`]: 'accepted',
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function rejectFriendRequest(uid: string, requesterUid: string, requestId?: string) {
  const userRef = firestore().collection('users').doc(uid);
  const resolvedRequestId = requestId ?? requestDocId(requesterUid, uid);
  await firestore().collection('friendRequests').doc(resolvedRequestId).set({
    status: 'declined',
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  await userRef.set({
    incomingFriendRequests: firestore.FieldValue.arrayRemove(requesterUid),
    [`friendRequestProfiles.${requesterUid}`]: firestore.FieldValue.delete(),
    [`friendRequestDecisions.${requesterUid}`]: 'declined',
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function cancelFriendRequest(uid: string, targetUid: string, requestId?: string) {
  const userRef = firestore().collection('users').doc(uid);
  const resolvedRequestId = requestId ?? requestDocId(uid, targetUid);
  await firestore().collection('friendRequests').doc(resolvedRequestId).set({
    status: 'cancelled',
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  await userRef.set({
    outgoingFriendRequests: firestore.FieldValue.arrayRemove(targetUid),
    [`friendRequestProfiles.${targetUid}`]: firestore.FieldValue.delete(),
    [`friendRequestDecisions.${targetUid}`]: 'cancelled',
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

async function findFriendshipRequestId(uid: string, friendUid: string) {
  const directId = requestDocId(uid, friendUid);
  const reverseId = requestDocId(friendUid, uid);
  const direct = await firestore().collection('friendRequests').doc(directId).get().catch(() => null);
  if (direct?.exists && direct.data()?.status === 'accepted') return directId;
  const reverse = await firestore().collection('friendRequests').doc(reverseId).get().catch(() => null);
  if (reverse?.exists && reverse.data()?.status === 'accepted') return reverseId;
  return null;
}

export async function removeFriend(uid: string, friendUid: string) {
  const userRef = firestore().collection('users').doc(uid);
  const requestId = await findFriendshipRequestId(uid, friendUid);
  if (requestId) {
    await firestore().collection('friendRequests').doc(requestId).set({
      status: 'removed',
      updatedAt: firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  }
  await userRef.set({
    friends: firestore.FieldValue.arrayRemove(friendUid),
    incomingFriendRequests: firestore.FieldValue.arrayRemove(friendUid),
    outgoingFriendRequests: firestore.FieldValue.arrayRemove(friendUid),
    [`friendRequestProfiles.${friendUid}`]: firestore.FieldValue.delete(),
    [`friendRequestDecisions.${friendUid}`]: 'removed',
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function getMutualFriendUids(uid: string): Promise<string[]> {
  const userDoc = await firestore().collection('users').doc(uid).get();
  const ownFriends = asStringArray(userDoc.data()?.friends);
  let requestState = { accepted: new Set<string>(), inactive: new Set<string>() };
  try {
    requestState = await getFriendRequestState(uid);
  } catch {}
  let reciprocalFriends: string[] = [];
  try {
    const reciprocalSnap = await firestore()
      .collection('users')
      .where('friends', 'array-contains', uid)
      .get();
    reciprocalFriends = reciprocalSnap.docs.map((doc) => doc.id);
  } catch {}

  const all = new Set([...requestState.accepted, ...ownFriends, ...reciprocalFriends]);
  requestState.inactive.forEach((id) => all.delete(id));
  all.delete(uid);
  return Array.from(all).filter(Boolean);
}

export type FriendLiveLocation = {
  uid: string;
  name: string;
  driverID: string;
  latitude: number;
  longitude: number;
  heading?: number | null;
  speed?: number | null;
  updatedAt?: number;
  photoURL?: string;
};

export async function setLocationSharing(uid: string, enabled: boolean) {
  await firestore().collection('users').doc(uid).set({
    locationSharingEnabled: enabled,
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

export async function updateLiveLocation(
  uid: string,
  location: {
    latitude: number;
    longitude: number;
    heading?: number | null;
    speed?: number | null;
  },
) {
  await firestore().collection('users').doc(uid).set({
    liveLocation: {
      ...location,
      updatedAt: Date.now(),
    },
    updatedAt: firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
}

export function subscribeFriendLocations(
  friendUids: string[],
  callback: (locations: FriendLiveLocation[]) => void,
) {
  const ids = friendUids.filter(Boolean);
  if (ids.length === 0) {
    callback([]);
    return () => {};
  }

  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += 10) chunks.push(ids.slice(i, i + 10));
  const byUid = new Map<string, FriendLiveLocation>();
  const emit = () => callback(Array.from(byUid.values()).sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0)));

  const unsubscribers = chunks.map((chunk) =>
    firestore()
      .collection('users')
      .where(firestore.FieldPath.documentId(), 'in', chunk)
      .onSnapshot((snap) => {
        snap.docs.forEach((doc) => {
          const data = doc.data();
          const loc = data.liveLocation;
          const isFresh = typeof loc?.updatedAt === 'number' && Date.now() - loc.updatedAt <= 30 * 60 * 1000;
          if (
            data.locationSharingEnabled &&
            typeof loc?.latitude === 'number' &&
            typeof loc?.longitude === 'number' &&
            isFresh
          ) {
            byUid.set(doc.id, {
              uid: doc.id,
              name: data.name ?? 'Friend',
              driverID: data.driverID ?? '',
              photoURL: data.photoURL ?? undefined,
              latitude: loc.latitude,
              longitude: loc.longitude,
              heading: loc.heading ?? null,
              speed: loc.speed ?? null,
              updatedAt: loc.updatedAt,
            });
          } else {
            byUid.delete(doc.id);
          }
        });
        emit();
      }, () => emit()),
  );

  return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
}
