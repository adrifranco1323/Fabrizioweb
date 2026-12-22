import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react'

// Encabezado de tabla que ordena por `field` al hacer clic
export default function SortHeader({ field, sortField, sortDirection, onSort, children, className = '' }) {
  const isActive = sortField === field
  const DirectionIcon = isActive ? (sortDirection === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown
  return (
    <th className={`py-2.5 px-4 ${className}`}>
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex items-center gap-1.5 hover:text-white"
        aria-label={`Sort by ${children}, ${isActive && sortDirection === 'asc' ? 'descending' : 'ascending'}`}
      >
        {children}
        <DirectionIcon className={`h-3.5 w-3.5 ${isActive ? 'text-emerald-400' : 'text-slate-500'}`} />
      </button>
    </th>
  )
}
