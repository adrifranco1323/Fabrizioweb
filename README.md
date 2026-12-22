# FAE Property Management

Portal de administración de casas: estados de cuenta, movimientos (ingresos y gastos),
calendario de visitas y reservas, clientes, proveedores y cuentas compartidas.
Los dueños entran con un código de acceso y ven solo su casa (o su cuenta compartida).

**Tecnología:** React 19 + Vite + Tailwind, Firebase (Auth, Firestore `fabriziodb`,
Storage, Cloud Functions en `functions/`).

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor local de desarrollo |
| `npm run build` | Compila la app en `dist/` |
| `npm test` | Tests de la lógica (saldos, calendario, códigos, montos) |
| `npm run lint` | Revisa el código con oxlint |
| `cd functions && npm run lint && npm run build` | Revisa y compila las Cloud Functions |

## Estructura

- `src/components/`: una pantalla o pestaña por archivo. Las pestañas se cargan solo al abrirlas.
- `src/utils/`: lógica sin interfaz y con tests:
  - `statement.js`: periodos y saldos. Un movimiento sin fecha no entra en ningún periodo
    ni en el saldo; se muestra aparte para que el admin le asigne fecha.
  - `sharedAccounts.js`, `calendarEvents.js`, `accessCode.js`, `formatMoney.js`, `pdf.js`.
- `src/firebase/`: conexión a Firebase (`storage.js` va aparte para no cargarlo al inicio).
- `functions/src/index.ts`: roles de usuario, inicio de sesión de dueños (con límite de
  intentos), cierre de sesiones al cambiar un código, sincronización con Lodgify cada
  15 minutos y respaldo mensual de Firestore.
- `firestore.rules`, `storage.rules`: permisos por rol (admin, assistant, maid, owner).

## Roles

| Rol | Acceso |
|---|---|
| admin | Todo |
| assistant | Estados de cuenta, movimientos (crear), proveedores, calendario |
| maid | Solo calendario |
| owner | Su casa o cuenta compartida, entra con código de acceso |

## Publicar

```
npm run build
firebase deploy --only hosting
firebase deploy --only functions
firebase deploy --only firestore:rules,storage
```
