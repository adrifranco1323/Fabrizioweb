import { Component } from 'react'

// Si una pestaña no se puede cargar (sin conexión y sin copia guardada, o un error),
// muestra un aviso en esa pestaña en vez de dejar toda la app en blanco.
// Se usa con key={pestaña}: al cambiar de pestaña se monta de nuevo y vuelve a intentar.
export default class TabErrorBoundary extends Component {
  state = { error: null }

  static getDerivedStateFromError(error) {
    return { error }
  }

  componentDidCatch(error) {
    console.error('No se pudo mostrar la sección:', error)
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-6 text-center text-sm text-amber-200">
        <p className="font-bold">No se pudo cargar esta sección.</p>
        <p className="mt-1 text-xs text-amber-200/80">
          {navigator.onLine ? 'Ocurrió un error inesperado.' : 'Parece que no hay conexión a internet.'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 rounded-lg border border-amber-500/40 px-4 py-2 text-xs font-semibold hover:bg-amber-500/20"
        >
          Reintentar
        </button>
      </div>
    )
  }
}
