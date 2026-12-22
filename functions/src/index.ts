/**
 * Import function triggers from their respective submodules:
 *
 * import {onCall} from "firebase-functions/v2/https";
 * import {onDocumentWritten} from "firebase-functions/v2/firestore";
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

import {logger, setGlobalOptions} from "firebase-functions";
import {onCall, HttpsError} from "firebase-functions/v2/https";
import {onSchedule} from "firebase-functions/v2/scheduler";
import {onDocumentWritten} from "firebase-functions/v2/firestore";
import {createHash} from "node:crypto";
import {getApp, initializeApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore} from "firebase-admin/firestore";
import {GoogleAuth} from "google-auth-library";
// import {onRequest} from "firebase-functions/https";
// import * as logger from "firebase-functions/logger";

// Start writing functions
// https://firebase.google.com/docs/functions/typescript

// For cost control, you can set the maximum number of containers that can be
// running at the same time. This helps mitigate the impact of unexpected
// traffic spikes by instead downgrading performance. This limit is a
// per-function limit. You can override the limit for each function using the
// `maxInstances` option in the function's options, e.g.
// `onRequest({ maxInstances: 5 }, (req, res) => { ... })`.
// NOTE: setGlobalOptions does not apply to functions using the v1 API. V1
// functions should each use functions.runWith({ maxInstances: 10 }) instead.
// In the v1 API, each function can only serve one request per container, so
// this will be the maximum concurrent request count.
setGlobalOptions({maxInstances: 10});

initializeApp();

const INITIAL_ADMIN_UID = "Z1bcROoshfhExCgPhD1FWS8zDDp1";
const FIRESTORE_DATABASE_ID = "fabriziodb";
const BACKUP_BUCKET = "fabricio-3a3d7.firebasestorage.app";
const LODGIFY_SYNC_CONFIG = [
  {
    propertyName: "Pacifico L302",
    calendarUrl: "https://www.lodgify.com/29d2107e-bbf1-4a88-9fce-a46fc461d9f7.ics",
  },
  {
    propertyName: "Pacifico L902",
    calendarUrl: "https://www.lodgify.com/7103e77f-6914-47de-87e3-7932bcdb3220.ics",
  },
];

function getCostaRicaDate() {
  const dateParts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Costa_Rica",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const date = Object.fromEntries(dateParts.map(({type, value}) => [type, value]));
  return `${date.year}-${date.month}-${date.day}`;
}

async function startFirestoreBackup(kind: "historical" | "monthly") {
  const projectId = getApp().options.projectId;
  if (!projectId) throw new Error("No se pudo determinar el proyecto de Firebase.");

  const auth = new GoogleAuth({
    scopes: ["https://www.googleapis.com/auth/datastore"],
  });
  const client = await auth.getClient();
  const date = getCostaRicaDate();
  const outputUriPrefix = `gs://${BACKUP_BUCKET}/firestore-backups/${FIRESTORE_DATABASE_ID}/${kind}/${date}`;
  const response = await client.request<{name?: string}>({
    url: `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${FIRESTORE_DATABASE_ID}:exportDocuments`,
    method: "POST",
    data: {outputUriPrefix},
  });

  logger.info("Respaldo de Firestore iniciado", {
    kind,
    outputUriPrefix,
    operation: response.data.name,
  });
}

export const monthlyFirestoreBackup = onSchedule({
  schedule: "0 2 20 * *",
  timeZone: "America/Costa_Rica",
  region: "us-central1",
  timeoutSeconds: 540,
}, async () => {
  await startFirestoreBackup("monthly");
});

type LodgifyEvent = {
  uid: string;
  summary: string;
  startDate: string;
  endDate: string;
  endDateExclusive: string;
};

function parseIcalDate(value: string) {
  const date = value.trim().slice(0, 8);
  if (!/^\d{8}$/.test(date)) return "";
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
}

function subtractOneDay(isoDate: string) {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

function parseLodgifyCalendar(calendarText: string): LodgifyEvent[] {
  const lines = calendarText.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "").split(/\r?\n/);
  const events: LodgifyEvent[] = [];
  let current: Partial<LodgifyEvent> | null = null;

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      current = {};
      continue;
    }
    if (line === "END:VEVENT") {
      if (current?.uid && current.startDate && current.endDateExclusive) {
        events.push({
          uid: current.uid,
          summary: current.summary || "Reserva Lodgify",
          startDate: current.startDate,
          endDate: subtractOneDay(current.endDateExclusive),
          endDateExclusive: current.endDateExclusive,
        });
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const separator = line.indexOf(":");
    if (separator === -1) continue;
    const name = line.slice(0, separator).split(";")[0];
    const value = line.slice(separator + 1);
    if (name === "UID") current.uid = value;
    if (name === "SUMMARY") current.summary = value;
    if (name === "DTSTART") current.startDate = parseIcalDate(value);
    if (name === "DTEND") current.endDateExclusive = parseIcalDate(value);
  }

  return events;
}

async function syncLodgifyProperty(
  db: FirebaseFirestore.Firestore,
  config: {propertyName: string; calendarUrl: string},
) {
  const propertyQuery = await db.collection("propertyCalendarDirectory")
    .where("name", "==", config.propertyName)
    .limit(1)
    .get();
  if (propertyQuery.empty) {
    throw new Error(`No se encontró la propiedad "${config.propertyName}".`);
  }

  const propertyId = propertyQuery.docs[0].id;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);
  let calendarText: string;
  try {
    const response = await fetch(config.calendarUrl, {signal: controller.signal});
    if (!response.ok) throw new Error(`Lodgify respondió con ${response.status} para ${config.propertyName}.`);
    calendarText = await response.text();
  } finally {
    clearTimeout(timeout);
  }

  const incomingEvents = parseLodgifyCalendar(calendarText);
  const existingSnapshot = await db.collection("visits").where("propertyId", "==", propertyId).get();
  const imported = existingSnapshot.docs.filter((item) => item.data().source === "lodgify");
  const existingByUid = new Map(imported.map((item) => [item.data().lodgifyUid, item]));
  const incomingUids = new Set(incomingEvents.map((event) => event.uid));
  type Operation = {
    type: "set" | "update" | "delete";
    ref: FirebaseFirestore.DocumentReference;
    data?: Record<string, unknown>;
  };
  const operations: Operation[] = [];

  for (const event of incomingEvents) {
    const data = {
      propertyId,
      eventKind: "visit",
      type: "rental",
      guestName: event.summary,
      startDate: event.startDate,
      endDate: event.endDate,
      notes: "Sincronizado desde Lodgify",
      source: "lodgify",
      lodgifyUid: event.uid,
      lodgifyEndDateExclusive: event.endDateExclusive,
      updatedAt: new Date(),
    };
    const existing = existingByUid.get(event.uid);
    if (existing) {
      operations.push({type: "update", ref: existing.ref, data});
    } else {
      operations.push({type: "set", ref: db.collection("visits").doc(), data: {...data, createdAt: new Date()}});
    }
  }

  for (const item of imported) {
    if (!incomingUids.has(item.data().lodgifyUid)) {
      operations.push({type: "delete", ref: item.ref});
    }
  }

  for (let index = 0; index < operations.length; index += 450) {
    const batch = db.batch();
    operations.slice(index, index + 450).forEach((operation) => {
      if (operation.type === "delete") batch.delete(operation.ref);
      if (operation.type === "update") batch.update(operation.ref, operation.data || {});
      if (operation.type === "set") batch.set(operation.ref, operation.data || {});
    });
    await batch.commit();
  }

  return {
    propertyName: config.propertyName,
    created: incomingEvents.filter((event) => !existingByUid.has(event.uid)).length,
    updated: incomingEvents.filter((event) => existingByUid.has(event.uid)).length,
    removed: imported.filter((item) => !incomingUids.has(item.data().lodgifyUid)).length,
  };
}

export const syncLodgifyCalendars = onSchedule({
  schedule: "every 15 minutes",
  timeZone: "America/Costa_Rica",
  region: "us-central1",
  timeoutSeconds: 120,
  maxInstances: 1,
}, async () => {
  const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
  const results = [];
  for (const config of LODGIFY_SYNC_CONFIG) {
    try {
      results.push(await syncLodgifyProperty(db, config));
    } catch (error) {
      logger.error("Error sincronizando Lodgify", {
        propertyName: config.propertyName,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  logger.info("Sincronización de Lodgify completada", {results});
});

// export const helloWorld = onRequest((request, response) => {
//   logger.info("Hello logs!", {structuredData: true});
//   response.send("Hello from Firebase!");
// });

// Solo un admin puede cambiar la contraseña de otro usuario (Firebase nunca expone
// contraseñas en texto plano, ni siquiera al dueño del proyecto; esto es lo más
// cercano a "gestionarlas" que permite la plataforma).
export const adminSetUserPassword = onCall(async (request) => {
  const callerUid = request.auth?.uid;
  if (!callerUid) {
    throw new HttpsError("unauthenticated", "Debes iniciar sesión.");
  }

  if (callerUid !== INITIAL_ADMIN_UID && request.auth?.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Solo un administrador puede cambiar contraseñas.");
  }

  const targetUid = request.data?.targetUid;
  const newPassword = request.data?.newPassword;
  if (typeof targetUid !== "string" || !targetUid) {
    throw new HttpsError("invalid-argument", "Falta el usuario objetivo.");
  }
  if (typeof newPassword !== "string" || newPassword.length < 6) {
    throw new HttpsError("invalid-argument", "La contraseña debe tener al menos 6 caracteres.");
  }

  await getAuth().updateUser(targetUid, {password: newPassword});
  return {success: true};
});

export const adminSetUserRole = onCall(async (request) => {
  if (request.auth?.uid !== INITIAL_ADMIN_UID && request.auth?.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Solo el administrador principal puede cambiar roles.");
  }
  const {targetUid, role, username} = request.data || {};
  if (typeof targetUid !== "string" || !targetUid || !["admin", "assistant", "maid"].includes(role)) {
    throw new HttpsError("invalid-argument", "Usuario o rol inválido.");
  }
  if (targetUid === INITIAL_ADMIN_UID && role !== "admin") {
    throw new HttpsError("failed-precondition", "El administrador principal no se puede degradar.");
  }
  const auth = getAuth();
  const target = await auth.getUser(targetUid);
  await auth.setCustomUserClaims(targetUid, {...target.customClaims, role});
  const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
  await db.collection("users").doc(targetUid).set({
    username: typeof username === "string" ? username : (target.displayName || target.email?.split("@")[0] || ""),
    role,
  }, {merge: true});
  return {success: true};
});

export const adminDeleteUser = onCall(async (request) => {
  if (request.auth?.uid !== INITIAL_ADMIN_UID && request.auth?.token.role !== "admin") {
    throw new HttpsError("permission-denied", "Solo un administrador puede eliminar usuarios.");
  }
  const targetUid = request.data?.targetUid;
  const isProtected = targetUid === INITIAL_ADMIN_UID || targetUid === request.auth?.uid;
  if (typeof targetUid !== "string" || !targetUid || isProtected) {
    throw new HttpsError("invalid-argument", "No se puede eliminar este usuario.");
  }
  const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
  await db.collection("users").doc(targetUid).delete();
  await getAuth().deleteUser(targetUid);
  return {success: true};
});

// Límite de intentos fallidos por IP, para que los códigos no se puedan adivinar probando
const SIGN_IN_WINDOW_MS = 15 * 60 * 1000;
const MAX_FAILED_SIGN_INS = 10;

function getClientKey(rawRequest: {ip?: string; headers: Record<string, string | string[] | undefined>}) {
  const forwarded = rawRequest.headers["x-forwarded-for"];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(",")[0].trim() || rawRequest.ip || "unknown";
  // Se guarda un hash, no la IP
  return createHash("sha256").update(ip).digest("hex");
}

async function assertNotRateLimited(ref: FirebaseFirestore.DocumentReference) {
  const snap = await ref.get();
  const data = snap.data();
  if (data && Date.now() - data.windowStart < SIGN_IN_WINDOW_MS && data.failures >= MAX_FAILED_SIGN_INS) {
    throw new HttpsError("resource-exhausted", "Demasiados intentos. Espera 15 minutos.");
  }
}

async function recordFailedSignIn(db: FirebaseFirestore.Firestore, ref: FirebaseFirestore.DocumentReference) {
  await db.runTransaction(async (transaction) => {
    const data = (await transaction.get(ref)).data();
    const windowExpired = !data || Date.now() - data.windowStart >= SIGN_IN_WINDOW_MS;
    transaction.set(ref, {
      windowStart: windowExpired ? Date.now() : data.windowStart,
      failures: windowExpired ? 1 : data.failures + 1,
    });
  });
}

export const ownerSignIn = onCall(async (request) => {
  const code = typeof request.data?.accessCode === "string" ? request.data.accessCode.trim().toUpperCase() : "";
  if (!code) throw new HttpsError("invalid-argument", "Falta el código de acceso.");
  const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
  const attemptsRef = db.collection("ownerSignInAttempts").doc(getClientKey(request.rawRequest));
  await assertNotRateLimited(attemptsRef);

  const propertyQuery = await db.collection("properties").where("accessCode", "==", code).limit(1).get();
  if (!propertyQuery.empty) {
    const propertyId = propertyQuery.docs[0].id;
    const token = await getAuth().createCustomToken(`owner_${propertyId}`, {role: "owner", propertyId});
    await attemptsRef.delete();
    return {token, propertyId};
  }
  const accountQuery = await db.collection("sharedAccounts").where("accessCode", "==", code).limit(1).get();
  if (accountQuery.empty) {
    await recordFailedSignIn(db, attemptsRef);
    throw new HttpsError("permission-denied", "Código inválido.");
  }
  const accountId = accountQuery.docs[0].id;
  const token = await getAuth().createCustomToken(`owner_account_${accountId}`, {role: "owner", accountId});
  await attemptsRef.delete();
  return {token, accountId};
});

// Cuando cambia o se borra el código de una casa o cuenta compartida, se cierran las
// sesiones abiertas con el código anterior (el acceso termina en menos de una hora,
// cuando vence el token actual).
async function revokeOwnerSessions(uid: string) {
  try {
    await getAuth().revokeRefreshTokens(uid);
    logger.info("Sesiones de propietario revocadas", {uid});
  } catch (error) {
    if ((error as {code?: string}).code !== "auth/user-not-found") throw error;
  }
}

type DocumentChange = {
  data?: {before: FirebaseFirestore.DocumentSnapshot; after: FirebaseFirestore.DocumentSnapshot};
};

function accessCodeChanged(event: DocumentChange) {
  const before = event.data?.before.data();
  const after = event.data?.after.data();
  return Boolean(before?.accessCode) && before?.accessCode !== after?.accessCode;
}

export const revokeOwnerOnPropertyCodeChange = onDocumentWritten({
  document: "properties/{propertyId}",
  database: FIRESTORE_DATABASE_ID,
  region: "us-central1",
}, async (event) => {
  if (accessCodeChanged(event)) await revokeOwnerSessions(`owner_${event.params.propertyId}`);
});

export const revokeOwnerOnAccountCodeChange = onDocumentWritten({
  document: "sharedAccounts/{accountId}",
  database: FIRESTORE_DATABASE_ID,
  region: "us-central1",
}, async (event) => {
  if (accessCodeChanged(event)) await revokeOwnerSessions(`owner_account_${event.params.accountId}`);
});

export const migrateCalendarData = onCall(async (request) => {
  if (request.auth?.uid !== INITIAL_ADMIN_UID) {
    throw new HttpsError("permission-denied", "Solo el administrador principal puede migrar los datos.");
  }
  const db = getFirestore(getApp(), FIRESTORE_DATABASE_ID);
  const [properties, clients, providers, users] = await Promise.all([
    db.collection("properties").get(),
    db.collection("clients").get(),
    db.collection("providers").get(),
    db.collection("users").get(),
  ]);
  const clientNames = new Map(clients.docs.map((client) => {
    const data = client.data();
    return [client.id, `${data.firstName || ""} ${data.lastName || ""}`.trim()];
  }));
  let batch = db.batch();
  let operations = 0;
  const commitIfFull = async () => {
    if (operations >= 450) {
      await batch.commit();
      batch = db.batch();
      operations = 0;
    }
  };

  for (const property of properties.docs) {
    const data = property.data();
    const propertyName = data.name || "Casa sin nombre";
    batch.set(db.collection("propertyCalendarDirectory").doc(property.id), {name: propertyName}, {merge: true});
    operations++;
    batch.set(db.collection("propertyStatementDirectory").doc(property.id), {
      name: propertyName,
      ownerName: clientNames.get(data.clientId) || data.ownerName || data.owner || "",
    }, {merge: true});
    operations++;
    for (let index = 0; index < Math.min((data.birthdays || []).length, 4); index++) {
      const birthday = data.birthdays[index];
      if (!birthday.date) continue;
      batch.set(db.collection("birthdays").doc(`${property.id}_${index}`), {
        propertyId: property.id,
        propertyName,
        name: birthday.name || "",
        date: birthday.date,
        note: birthday.note || "",
      }, {merge: true});
      operations++;
      await commitIfFull();
    }
    await commitIfFull();
  }

  for (const provider of providers.docs) {
    batch.set(db.collection("providerDirectory").doc(provider.id), {name: provider.data().name || ""}, {merge: true});
    operations++;
    await commitIfFull();
  }
  if (operations) await batch.commit();

  for (const user of users.docs) {
    const role = user.id === INITIAL_ADMIN_UID ? "admin" : user.data().role;
    if (["admin", "assistant", "maid"].includes(role)) {
      const authUser = await getAuth().getUser(user.id);
      await getAuth().setCustomUserClaims(user.id, {...authUser.customClaims, role});
    }
  }
  return {properties: properties.size, providers: providers.size};
});
