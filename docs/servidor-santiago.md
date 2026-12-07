# Servidor de salas de Santiago

## Por qué existe

Las Salas de Cloudflare (Durable Objects) no se crean en Sudamérica: aunque el código pide
`locationHint: 'sam'`, Cloudflare las manda al este de Norteamérica
([documentación](https://developers.cloudflare.com/durable-objects/reference/data-location/)).
Desde Chile eso son 150 a 250 ms de ida y vuelta, y fue el lag que se sintió en la primera prueba
con amigos (14 de noviembre de 2026).

El servidor de Santiago corre **las mismas Salas** (`apps/server/src/roomHost.ts`) en Node, en una
máquina de Google Cloud en Santiago (`southamerica-west1`). El juego web, la página y el registro
de errores (D1) siguen en Cloudflare.

## Piezas

| Pieza                              | Qué hace                                                                   |
| ---------------------------------- | -------------------------------------------------------------------------- |
| `apps/server/src/roomHost.ts`      | La Sala, sin saber dónde corre. La usan Cloudflare (`room.ts`) y Santiago. |
| `apps/server/node/main.ts`         | El servidor Node: `/health`, `/api/rooms`, `/api/quick` y los sockets.     |
| `scripts/sala/instalar.sh`         | Deja una máquina nueva lista: Node 22, Caddy (HTTPS) y el servicio `sala`. |
| CI (`ci.yml`, solo `main`)         | Arma `sala.mjs` y lo sube a la versión `sala` de GitHub (Releases).        |
| `apps/client/src/net/serverUrl.ts` | `SANTIAGO_URL`: si tiene dirección, las salas van ahí.                     |

La máquina revisa cada 2 minutos si hay un `sala.mjs` nuevo y lo instala **solo cuando no hay nadie
conectado** (o tras 30 minutos esperando). Así publicar un cambio no corta una partida. Si sube
`PROTOCOL_VERSION`, quien abra el juego en esos minutos verá "recarga la página" hasta que la
máquina se actualice.

## Crear la máquina (una vez)

1. Entrar a [console.cloud.google.com](https://console.cloud.google.com) con una cuenta de Google,
   crear un proyecto (por ejemplo `crisol`) y activar la facturación (las cuentas nuevas traen
   US$300 de crédito por 90 días).
2. Abrir **Cloud Shell** (el ícono `>_` arriba a la derecha) y pegar:

   ```bash
   gcloud services enable compute.googleapis.com
   gcloud compute addresses create crisol-sala --region=southamerica-west1
   gcloud compute firewall-rules create crisol-web --allow=tcp:80,tcp:443 --target-tags=crisol-sala || true
   gcloud compute firewall-rules create crisol-rtc --allow=udp:40000-40199 --target-tags=crisol-sala || true
   gcloud compute instances create crisol-sala \
     --zone=southamerica-west1-b --machine-type=e2-micro \
     --image-family=debian-12 --image-project=debian-cloud \
     --address=crisol-sala --tags=crisol-sala \
     --metadata=startup-script='curl -fsSL https://raw.githubusercontent.com/tomasrojasmurua/Crisol-de-Ysmar/main/scripts/sala/instalar.sh | bash'
   gcloud compute addresses describe crisol-sala --region=southamerica-west1 --format='value(address)'
   ```

3. La última línea muestra la IP (por ejemplo `34.176.10.20`). A los 3 o 4 minutos,
   `https://34-176-10-20.sslip.io/health` debe responder `{"ok":true,…}`.
4. Poner esa dirección en `SANTIAGO_URL` (hoy: `https://34-176-182-249.sslip.io`) (`apps/client/src/net/serverUrl.ts`) y publicar.

Costo aproximado: unos US$12 al mes (máquina e2-micro, disco e IP fija); el tráfico de una prueba
con 6 amigos son centavos.

## El canal que no espera (UDP)

Además del WebSocket, la Sala abre con cada celular un canal WebRTC por UDP para los estados
(`apps/server/node/rtc.ts`, ver "Canal que no espera" en [arquitectura.md](arquitectura.md)). Usa
los puertos UDP 40000 a 40199, que deben estar abiertos en el firewall de Google Cloud (la regla
`crisol-rtc` de arriba; en una máquina creada antes, pegar solo esa línea en Cloud Shell). Sin esa
regla el juego anda igual, todo por WebSocket, y el resumen de red dice "Canal rápido: no abrió".
La regla solo vale para máquinas con la etiqueta `crisol-sala`: el 7 de diciembre la regla existía
pero la máquina no tenía la etiqueta, y el canal estuvo cerrado sin que nadie lo notara. Se arregla
con `gcloud compute instances add-tags crisol-sala --zone=southamerica-west1-b --tags=crisol-sala`.
Desde entonces el flujo **Vigilar la fluidez** lo prueba cada mañana y abre un aviso si no abre.

- `SALA_RTC=0` lo apaga; `SALA_RTC_PUERTOS=40000-40199` cambia los puertos.
- La IP pública se pide a los metadatos de Google Cloud; `SALA_IP` la fija a mano.
- Solo para pruebas: `SALA_RTC_PERDIDA=0.15` pierde a propósito un 15% de los estados por el canal.

## Si algo falla

Cuántas salas aguanta, el respaldo automático en Cloudflare, la vigilancia y cómo agrandar la
máquina: [carga.md](carga.md).

- **El juego no conecta:** si Santiago no contesta, las salas nuevas ya se crean solas en
  Cloudflare. Abrir el juego con `?sala=cloudflare` al final de la dirección lo fuerza (con más
  lag, pero andan). Para todos y para siempre: dejar `SANTIAGO_URL` vacío y publicar.
- **Ver qué pasa en la máquina:** en Cloud Shell,
  `gcloud compute ssh crisol-sala --zone=southamerica-west1-b` y luego
  `sudo journalctl -u sala -n 50` (servidor) o `sudo journalctl -u sala-actualizar -n 20`.
- **Probarla con celulares simulados:** en GitHub, Actions → "Probar el servidor de salas" →
  Run workflow (4 celulares en "Libre de 4", con cortes de señal). O a mano:
  `SALA=https://34-176-10-20.sslip.io pnpm exec vitest run --config apps/server/red/vitest.config.ts`.
- Los errores de las Salas de Santiago llegan al mismo registro (D1) con el celular
  "servidor Santiago". El resumen de cada partida dice qué servidor de salas usó.
