import { useEffect, useMemo, useState } from 'react'
import { Eye, Filter, History } from 'lucide-react'
import { collection, getDocs } from 'firebase/firestore'
import { db } from '../firebase/config'
import { subscribeAuditLogs } from '../utils/auditLog'
import { formatMoney } from '../utils/formatMoney'

const AMOUNT_FIELDS = new Set(['amountCRC', 'amountUSD', 'originalAmount', 'exchangeRate'])

const ACTION_LABELS = {
  create: 'Creación',
  update: 'Modificación',
  delete: 'Eliminación',
}

const ENTITY_LABELS = {
  property: 'Casa',
  client: 'Cliente',
  provider: 'Proveedor',
  contract: 'Contrato / servicio',
  income: 'Ingreso',
  expense: 'Gasto',
  visit: 'Calendario',
  birthday: 'Cumpleaños',
}

function formatDate(value) {
  return new Date(value).toLocaleString('es-CR', {
    timeZone: 'America/Costa_Rica',
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatValue(value, field, names) {
  if ((field === 'propertyId' || field === 'providerId') && value && names[value]) return names[value]
  if (value === null || value === undefined || value === '') return '—'
  if (AMOUNT_FIELDS.has(field) && typeof value === 'number' && Number.isFinite(value)) return formatMoney(value)
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

export default function AuditLog() {
  const [logs, setLogs] = useState([])
  const [loadError, setLoadError] = useState(false)
  const [action, setAction] = useState('')
  const [entityType, setEntityType] = useState('')
  const [actor, setActor] = useState('')
  const [expandedId, setExpandedId] = useState(null)

  useEffect(() => {
    return subscribeAuditLogs(setLogs, error => {
      console.error('No se pudo cargar la bitácora:', error)
      setLoadError(true)
    })
  }, [])

  const [names, setNames] = useState({})
  useEffect(() => {
    Promise.all([getDocs(collection(db, 'properties')), getDocs(collection(db, 'providers'))])
      .then(snaps => {
        const map = {}
        snaps.forEach(snap => snap.docs.forEach(d => { map[d.id] = d.data().name || d.data().companyName || d.id }))
        setNames(map)
      })
      .catch(error => console.error('No se pudieron cargar los nombres:', error))
  }, [])

  const actors = useMemo(() => [...new Set(logs.map(log => log.actorName).filter(Boolean))].sort(), [logs])
  const filteredLogs = logs.filter(log => {
    const sameAction = !action || log.action === action
    const sameEntity = !entityType || log.entityType === entityType
    const sameActor = !actor || log.actorName === actor
    return sameAction && sameEntity && sameActor
  })

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-700 bg-slate-800 p-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-emerald-500/10 p-2.5 text-emerald-400">
            <History className="h-6 w-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Bitácora de cambios</h2>
            <p className="text-xs text-slate-400">Registro compartido de las acciones realizadas en el sistema</p>
            {loadError && <p className="text-xs text-rose-400">No se pudo cargar la bitácora.</p>}
          </div>
        </div>
      </div>

      <div className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-800 p-4 md:grid-cols-3">
        <label className="text-xs text-slate-400">
          <span className="mb-1 flex items-center gap-1"><Filter className="h-3.5 w-3.5" /> Acción</span>
          <select value={action} onChange={event => setAction(event.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-sm text-white">
            <option value="">Todas</option>
            {Object.entries(ACTION_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">Módulo</span>
          <select value={entityType} onChange={event => setEntityType(event.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-sm text-white">
            <option value="">Todos</option>
            {Object.entries(ENTITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="text-xs text-slate-400">
          <span className="mb-1 block">Usuario</span>
          <select value={actor} onChange={event => setActor(event.target.value)} className="w-full rounded-xl border border-slate-700 bg-slate-900 p-2.5 text-sm text-white">
            <option value="">Todos</option>
            {actors.map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto rounded-2xl border border-slate-700 bg-slate-800">
        <table className="w-full min-w-[760px] text-left text-xs">
          <thead className="border-b border-slate-700 text-slate-400">
            <tr>
              <th className="p-3">Fecha y hora</th>
              <th className="p-3">Acción</th>
              <th className="p-3">Qué modificó</th>
              <th className="p-3">Usuario</th>
              <th className="p-3">Detalles</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.map(log => (
              <tr key={log.id} className="border-b border-slate-700/60 text-slate-200 last:border-0">
                <td className="p-3 whitespace-nowrap">{formatDate(log.occurredAt)}</td>
                <td className="p-3">
                  <span className={`rounded-full px-2 py-1 font-semibold ${
                    log.action === 'create' ? 'bg-emerald-500/15 text-emerald-300' :
                      log.action === 'delete' ? 'bg-rose-500/15 text-rose-300' : 'bg-amber-500/15 text-amber-300'
                  }`}>
                    {ACTION_LABELS[log.action] || log.action}
                  </span>
                </td>
                <td className="p-3">{ENTITY_LABELS[log.entityType] || log.entityType} · {log.entityName}</td>
                <td className="p-3">{log.source === 'lodgify' ? 'Lodgify / sincronización automática' : log.actorName}</td>
                <td className="p-3 text-slate-400">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expandedId === log.id ? null : log.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-slate-700"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    {expandedId === log.id ? 'Ocultar' : 'Ver detalles'}
                  </button>
                  {expandedId === log.id && (
                    <div className="mt-2 max-w-md space-y-1 text-xs">
                      {log.changes?.length
                        ? log.changes.map(change => <div key={change.field}><span className="text-slate-300">{change.field}:</span> {formatValue(change.before, change.field, names)} → {formatValue(change.after, change.field, names)}</div>)
                        : <span>{log.changedFields?.join(', ') || 'Sin detalles'}</span>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!filteredLogs.length && (
              <tr><td colSpan="5" className="p-8 text-center text-slate-500">No hay acciones que coincidan con los filtros.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
