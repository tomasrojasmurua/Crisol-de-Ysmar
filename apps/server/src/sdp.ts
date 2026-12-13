/**
 * Arreglos a la oferta WebRTC de la Sala. libdatachannel (`node/rtcNativo.ts`) no sabe anunciar
 * otra IP; en Google Cloud la máquina solo ve la interna, así que hay que sumarle la pública.
 */

/** Suma a la oferta un candidato con la IP pública por cada uno con la interna (mismo puerto). */
export function announcePublic(sdp: string, ip: string | null): string {
  if (!ip) return sdp;
  const lines = sdp.split(/\r?\n/);
  const out: string[] = [];
  for (const line of lines) {
    out.push(line);
    const match = /^a=candidate:(\S+) (\d+) (udp|UDP) (\d+) (\S+) (\d+) typ host(.*)$/.exec(line);
    if (!match || match[5] === ip || (match[5] ?? '').includes(':')) continue;
    const [, foundation, component, proto, priority, , port, rest] = match;
    out.push(
      `a=candidate:${foundation}9 ${component} ${proto} ${Number(priority) - 1} ${ip} ${port} typ host${rest}`,
    );
  }
  return out.join('\r\n');
}
