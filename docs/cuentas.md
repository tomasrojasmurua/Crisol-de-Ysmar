# Cuentas de jugador

Desde diciembre de 2026, para jugar hay que **entrar con una cuenta**: nombre de usuario y
contraseña. El progreso (Grimorio, combos, Vestidor, Linaje, tutorial, Historia, estadísticas)
vive en la cuenta y baja solo a cualquier celular donde entres. Reemplaza al respaldo con código
([respaldo.md](respaldo.md)) como forma de llevar el hechicero a otro celular.

## Cómo funciona para el jugador

- Al abrir el juego sin sesión, el ingreso está en **la pantalla de carga** (`ui/AccountGate.ts`):
  el mismo Crisol pintado y el logo, con el ingreso donde iba la barra. La carga sigue por detrás,
  así que al entrar el menú ya está listo. No se puede cerrar. Tiene tres modos en el mismo cuadro:
  - **Entra al Crisol** (lo primero que se ve): usuario y contraseña. El progreso de la cuenta
    reemplaza al de este celular y la página se recarga.
  - **Crea tu cuenta** (con "¿No tienes cuenta? Créala"): usuario y contraseña. Si este celular ya tiene un
    hechicero, queda guardado en la cuenta tal cual ("Ilvar y todo su progreso quedarán
    guardados en tu cuenta"). Con "Traer mi hechicero de otro celular" se escribe el código de
    respaldo de ese celular y la cuenta nace con ese hechicero.
  - **Recupera tu cuenta**: usuario, código de recuperación y contraseña nueva. Cierra la sesión
    en todos los otros celulares.
- La sesión queda guardada en el celular (`crisol.cuenta`) y no se vuelve a pedir. No viaja al
  ícono de inicio del iPhone (no debe quedar en una dirección): ahí basta con entrar una vez, y
  el progreso baja solo. Ya no hace falta que el ícono lleve el progreso para no perderlo.
- **Tu cuenta**, la llave arriba a la derecha del menú (`ui/AccountSheet.ts`), muestra el
  usuario, cuándo se guardó, el código de recuperación y **Cerrar sesión** (guarda lo último,
  borra el progreso de este celular y vuelve a la puerta). El Vestidor tiene un enlace igual.
- **Código de recuperación:** es el código de respaldo de 12 letras del celular donde se creó la
  cuenta (`crisol.respaldo`). En otro celular no se conoce: "Crear un código" hace uno nuevo y el
  anterior deja de servir. Sin código y sin contraseña, solo se puede crear otra cuenta.
- Al abrir el juego con sesión, se pregunta a la cuenta si se jugó en otro celular desde la
  última vez (comparando la hora de guardado del servidor); si sí, se trae ese progreso y la
  página se recarga. Mientras tanto no se sube nada, para no pisarlo con lo viejo.
- El progreso se sube igual que antes el respaldo: al rato de abrir, cada 45 s si cambió algo,
  al volver al menú y al dejar la app (`platform/backup.ts`). Si dos celulares juegan a la vez,
  gana el último que guardó.

Nombres de usuario: 3 a 16 letras (con tildes y ñ), números, espacios, guiones. "Tomás", "tomas"
y "TOMAS" son el mismo usuario. Contraseñas: 6 a 64 letras.

## Servidor

El Worker de Cloudflare guarda las cuentas en la misma base D1 de los respaldos
(`crisol-perfiles`, enlace `PROFILES`). Las tablas se crean solas al primer uso.

Todas las rutas son `POST /api/cuenta/<acción>` con texto plano y JSON en el cuerpo (sin
"preflight", con `keepalive` al cerrar la app y sin secretos en la dirección). El detalle está en
`apps/server/src/accounts.ts`: `crear`, `entrar`, `leer`, `guardar`, `salir`, `recuperar` y
`codigo`.

- **Contraseñas:** PBKDF2-SHA256 con sal propia y 50.000 vueltas (unos 7 ms, dentro del tope de
  CPU del plan gratis de Workers). Cada cuenta guarda sus vueltas: se pueden subir después.
- **Intentos:** 8 contraseñas o códigos equivocados seguidos bloquean la cuenta 15 minutos.
- **Sesiones y códigos:** la base guarda solo su huella SHA-256. Quien lea la base no puede
  entrar como otro.

Tablas: `accounts` (`id`, `username`, `username_key` único, `pass_hash`, `pass_salt`,
`pass_iterations`, `recovery_id`, `data`, `created_at`, `updated_at`, `saves`, `failed`,
`locked_until`) y `sessions` (`id` = huella de la sesión, `account_id`, `created_at`).

Las rutas viejas del respaldo (`/api/perfil`) siguen vivas: con ellas una cuenta nueva trae al
hechicero de otro celular por su código, y las usa quien tenga abierta una versión anterior.

## Piezas

| Pieza                                 | Qué hace                                                     |
| ------------------------------------- | ------------------------------------------------------------ |
| `packages/protocol/src/account.ts`    | Reglas del nombre de usuario y la contraseña.                |
| `apps/server/src/accounts.ts`         | Las rutas y las tablas en D1.                                |
| `apps/client/src/platform/account.ts` | La sesión del celular: entrar, crear, traer y cerrar sesión. |
| `apps/client/src/platform/backup.ts`  | Sube el progreso a la cuenta cuando cambia.                  |
| `apps/client/src/ui/AccountGate.ts`   | La puerta antes del menú.                                    |
| `apps/client/src/ui/AccountSheet.ts`  | Tu cuenta en el menú.                                        |

Pendiente: que la Sala sepa qué cuenta es cada jugador (victorias por Linaje, rivalidades).
