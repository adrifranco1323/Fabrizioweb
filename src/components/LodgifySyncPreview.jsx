import { useCallback, useEffect, useState } from 'react'
import { collection, doc, getDocs, query, where, writeBatch, serverTimestamp } from 'firebase/firestore'
import { db } from '../firebase/config'
import { CalendarSync, RefreshCw } from 'lucide-react'
import { parseIcalEvents } from '../utils/ical'
import { recordAudit } from '../utils/auditLog'

const TARGET_PROPERTY_NAME = 'PRUEBA SYNC LODGIFY'
const isEnabled = import.meta.env.DEV && import.meta.env.VITE_LODGIFY_SYNC_ENABLED === 'true'
const isWriteEnabled = import.meta.env.VITE_LODGIFY_SYNC_WRITE === 'true'
const syncIntervalMinutes = Number(import.meta.env.VITE_LODGIFY_SYNC_INTERVAL_MINUTES || 15)

async function fetchLodgifyEvents() {
  const response = await fetch('/api/lodgify-calendar')
  if (!response.ok) throw new Error(`Lodgify respondió con ${response.status}.`)
  return parseIcalEvents(await response.text())
}

async function syncLodgifyEvents(propertyId, lodgifyEvents) {
  const existingSnapshot = await getDocs(query(collection(db, 'visits'), where('propertyId', '==', propertyId)))
  const existingImported = existingSnapshot.docs.filter(item => item.data().source === 'lodgify')
  const existingByUid = new Map(existingImported.map(item => [item.data().lodgifyUid, item]))
  const incomingUids = new Set(lodgifyEvents.map(event => event.uid))
  const batch = writeBatch(db)
  let created = 0
  let updated = 0
  let removed = 0

  lodgifyEvents.forEach(event => {
    const payload = {
      propertyId,
      eventKind: 'visit',
      type: 'rental',
      guestName: event.summary,
      startDate: event.startDate,
      endDate: event.endDate,
      notes: 'Sincronizado desde Lodgify',
      source: 'lodgify',
      lodgifyUid: event.uid,
      lodgifyEndDateExclusive: event.endDateExclusive,
      updatedAt: serverTimestamp(),
    }
    const existing = existingByUid.get(event.uid)
    if (existing) {
      batch.update(doc(db, 'visits', existing.id), payload)
      updated += 1
    } else {
      batch.set(doc(collection(db, 'visits')), { ...payload, createdAt: serverTimestamp() })
      created += 1
    }
  })

  existingImported.forEach(item => {
    if (!incomingUids.has(item.data().lodgifyUid)) {
      batch.delete(doc(db, 'visits', item.id))
      removed += 1
    }
  })

  if (created || updated || removed) await batch.commit()
  return { created, updated, removed }
}

export default function LodgifySyncPreview({ properties, onSynced, canSync }) {
  const [events, setEvents] = useState([])
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [syncing, setSyncing] = useState(false)
  const property = properties.find(item => item.name === TARGET_PROPERTY_NAME)
  const targetPropertyId = property?.id

  const syncCalendar = useCallback(async () => {
    if (!targetPropertyId) {
      setError(`No se encontró la propiedad "${TARGET_PROPERTY_NAME}" en el directorio del calendario.`)
      return
    }
    setSyncing(true)
    setStatus('Consultando Lodgify...')
    setError('')
    try {
      const loadedEvents = await fetchLodgifyEvents()
      setEvents(loadedEvents)
      if (isWriteEnabled && canSync) {
        const result = await syncLodgifyEvents(targetPropertyId, loadedEvents)
        setStatus(`Sincronización completada: ${result.created} nuevas, ${result.updated} actualizadas y ${result.removed} canceladas.`)
        if (result.created || result.updated || result.removed) {
          recordAudit({
            action: 'update',
            entityType: 'visit',
            entityName: 'Sincronización Lodgify',
            source: 'lodgify',
            changedFields: [`${result.created} creadas`, `${result.updated} actualizadas`, `${result.removed} eliminadas`],
          })
        }
        onSynced?.()
      } else {
        setStatus(canSync ? 'Feed cargado. La escritura está desactivada en la configuración local.' : 'Feed cargado. Solo los administradores pueden sincronizar reservas.')
      }
    } catch (loadError) {
      console.error('Error al sincronizar el calendario de Lodgify:', loadError)
      setEvents([])
      setError(loadError.message || 'No se pudo sincronizar el feed de Lodgify.')
      setStatus('')
    } finally {
      setSyncing(false)
    }
  }, [canSync, onSynced, targetPropertyId])

  useEffect(() => {
    if (!isEnabled || !isWriteEnabled || !canSync || !targetPropertyId || !Number.isFinite(syncIntervalMinutes) || syncIntervalMinutes <= 0) return undefined
    const initialSyncTimer = window.setTimeout(syncCalendar, 0)
    const timer = window.setInterval(syncCalendar, syncIntervalMinutes * 60 * 1000)
    return () => {
      window.clearTimeout(initialSyncTimer)
      window.clearInterval(timer)
    }
  }, [canSync, syncCalendar, targetPropertyId])

  if (!isEnabled) return null

  return (
    <section className="rounded-2xl border border-amber-500/30 bg-amber-500/5 p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-amber-300">
            <CalendarSync className="h-4 w-4" />
            <h3 className="font-semibold">Prueba local de Lodgify</h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Propiedad: {property?.name || TARGET_PROPERTY_NAME}. {isWriteEnabled ? 'Sincronización local activa.' : 'Modo lectura.'}
          </p>
        </div>
        <button
          type="button"
          onClick={syncCalendar}
          disabled={syncing}
          className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/20"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} /> Sincronizar ahora
        </button>
      </div>

      {status && <p className="mt-3 text-xs text-emerald-300">{status}</p>}
      {error && <p className="mt-3 text-xs text-rose-300">{error}</p>}
      {events.length > 0 && (
        <div className="mt-3 space-y-2">
          {events.map(event => (
            <div key={event.uid} className="rounded-xl border border-slate-700 bg-slate-900/60 p-3 text-xs">
              <p className="font-semibold text-white">{event.summary}</p>
              <p className="mt-1 text-slate-400">
                {event.startDate} a {event.endDate} (salida: {event.endDateExclusive})
              </p>
            </div>
          ))}
        </div>
      )}
      {!error && status && events.length === 0 && (
        <p className="mt-3 text-xs text-slate-400">El feed no contiene reservas actualmente.</p>
      )}
    </section>
  )
}
