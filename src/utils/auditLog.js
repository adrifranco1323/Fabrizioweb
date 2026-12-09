import { addDoc, collection, getDocs, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore'
import { auth, db } from '../firebase/config'

const COLLECTION = 'auditLogs'
const TECHNICAL_FIELDS = new Set(['createdAt', 'updatedAt', 'birthdays'])

const byDateDesc = (a, b) => new Date(b.occurredAt) - new Date(a.occurredAt)
const toLog = snapshot => ({ id: snapshot.id, ...snapshot.data() })

export function subscribeAuditLogs(onData, onError) {
  const q = query(collection(db, COLLECTION), orderBy('occurredAt', 'desc'), limit(1000))
  return onSnapshot(q, snap => onData(snap.docs.map(toLog)), onError)
}

export async function getEntityAuditLogs(entityId, entityType) {
  try {
    // Filtrar por entityType en la consulta: las reglas solo dejan a la asistente leer
    // logs de income/expense, y Firestore rechaza consultas que podrían devolver otros.
    const snap = await getDocs(query(
      collection(db, COLLECTION),
      where('entityId', '==', entityId),
      where('entityType', '==', entityType),
    ))
    return snap.docs.map(toLog).sort(byDateDesc)
  } catch (error) {
    console.error('No se pudo cargar el historial:', error)
    return []
  }
}

export function getAuditChanges(before = {}, after = {}) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})])
  return [...keys]
    .filter(field => !TECHNICAL_FIELDS.has(field))
    .filter(field => JSON.stringify(before?.[field]) !== JSON.stringify(after?.[field]))
    .map(field => ({
      field,
      before: before?.[field] ?? null,
      after: after?.[field] ?? null,
    }))
}

export function recordAudit({
  action,
  entityType,
  entityId = '',
  entityName = '',
  changedFields = [],
  changes = [],
  before = {},
  after = {},
  source = 'user',
}) {
  const user = auth.currentUser
  const resolvedChanges = changes.length ? changes : getAuditChanges(before, after)
  const entry = {
    action,
    entityType,
    entityId,
    entityName: entityName || entityType,
    changedFields: changedFields.length ? changedFields : resolvedChanges.map(change => change.field),
    changes: JSON.parse(JSON.stringify(resolvedChanges)),
    source,
    actorUid: user?.uid || '',
    actorName: user?.email || 'Usuario',
    actorRole: source === 'system' ? 'system' : 'user',
    occurredAt: new Date().toISOString(),
  }

  addDoc(collection(db, COLLECTION), entry).catch(error => {
    console.error('No se pudo guardar la bitácora:', error)
  })
}
