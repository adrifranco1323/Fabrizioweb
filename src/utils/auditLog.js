import { auth } from '../firebase/config'

const STORAGE_KEY = 'fae-local-audit-log'
const UPDATED_EVENT = 'fae-local-audit-log-updated'
const TECHNICAL_FIELDS = new Set(['createdAt', 'updatedAt', 'birthdays'])

function readLogs() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY)
    const logs = stored ? JSON.parse(stored) : []
    return Array.isArray(logs) ? logs : []
  } catch (error) {
    console.error('No se pudo leer la bitácora local:', error)
    return []
  }
}

export function getAuditLogs() {
  return readLogs().sort((a, b) => new Date(b.occurredAt) - new Date(a.occurredAt))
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
    id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    action,
    entityType,
    entityId,
    entityName: entityName || entityType,
    changedFields: changedFields.length ? changedFields : resolvedChanges.map(change => change.field),
    changes: resolvedChanges,
    source,
    actorUid: user?.uid || '',
    actorName: user?.email || 'Usuario local',
    actorRole: source === 'system' ? 'system' : 'user',
    occurredAt: new Date().toISOString(),
  }

  const logs = [entry, ...readLogs()].slice(0, 1000)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(logs))
    window.dispatchEvent(new CustomEvent(UPDATED_EVENT))
  } catch (error) {
    console.error('No se pudo guardar la bitácora local:', error)
  }
}

export { UPDATED_EVENT }
