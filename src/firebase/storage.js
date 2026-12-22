// Storage va en su propio módulo: solo lo usan las pestañas de movimientos, así no
// forma parte de la carga inicial de la app.
import { getStorage } from 'firebase/storage'
import { app } from './config'

export const storage = getStorage(app)
