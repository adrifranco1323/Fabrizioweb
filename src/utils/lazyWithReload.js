import { lazy } from 'react'

const RELOAD_FLAG = 'fae-chunk-reload'

// React.lazy con recuperación: si se publica una versión nueva mientras la app está abierta,
// los archivos de la versión vieja dejan de existir y abrir una pestaña fallaría. En ese caso
// se recarga la página una sola vez para tomar la versión nueva. Si vuelve a fallar (por
// ejemplo, sin conexión y sin copia en caché), el error llega al TabErrorBoundary.
export function lazyWithReload(importer) {
  return lazy(() => importer()
    .then(module => {
      sessionStorage.removeItem(RELOAD_FLAG)
      return module
    })
    .catch(error => {
      if (navigator.onLine && !sessionStorage.getItem(RELOAD_FLAG)) {
        sessionStorage.setItem(RELOAD_FLAG, '1')
        window.location.reload()
        return new Promise(() => {}) // la página se está recargando
      }
      throw error
    }))
}
