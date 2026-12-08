import { describe, expect, it } from 'vitest';
import { fluencyAlerts, matchAlerts, serverAlerts } from './alertas.mjs';

// El Galaxy A35 en la sala DZJE, el 5 de diciembre (resumen real, recortado).
const A35 = `Ping típico 24 ms · peor 5% 40 ms · máx 48 ms
Colchón final 4 pasos · máx 4 · vaciado 6 veces · cortes 1
Silencios de más de 100 ms: 5 · el más largo 4573 ms
Canal rápido: no abrió · todo por WebSocket
Servidor de salas: Santiago
Duración 3:22 · típico 125 fps · peor 1% 20 fps
Lento (menos de 50 fps): 6% del tiempo, desde 0:51
Tirones (cuadros de más de 50 ms): 129, 38 por minuto · la página ocupada en 207 (código 11% · estilo y diseño 2% · otro 87%)
Resolución: partió en 1; 0.85 en 0:07, 0.75 en 0:11, 0.85 en 0:41, 1 en 0:45…; terminó en 0.75
Sonido: sin cortes`;

// Una partida tranquila, con las líneas nuevas.
const CALM = `Servidor de salas: Santiago
Canal rápido: abrió en 1056 ms · 100% de los estados por él
Colchón final 3 pasos · máx 5 · vaciado 2 veces · cortes 0
Silencios de más de 100 ms: 1 · el más largo 140 ms
Duración 3:00 · típico 60 fps · peor 1% 52 fps
Lento (menos de 50 fps): nunca
Tirones (cuadros de más de 50 ms): 3, 1 por minuto
Jalones (cuadros saltados): 12, 4 por minuto
En plena pelea: nada nuevo que preparar
Resolución: 1.5 todo el rato
Sonido: sin cortes`;

describe('alertas de fluidez', () => {
  it('el A35 del 5 de diciembre tenía todo lo que se arregló después', () => {
    expect(matchAlerts(A35)).toEqual([
      '38 tirones por minuto',
      'la nitidez cambió 4+ veces',
      'canal rápido no abrió · todo por WebSocket',
      'un silencio de red de 4.6 s',
    ]);
  });

  it('una partida tranquila no avisa nada', () => {
    expect(matchAlerts(CALM)).toEqual([]);
  });

  it('avisa jalones y lo que apareció en plena pelea', () => {
    const detail = CALM.replace('12, 4 por minuto', '200, 66 por minuto').replace(
      'nada nuevo que preparar',
      '2 sombreadores compilados · 0 texturas subidas · 1 hechiceros bajados',
    );
    expect(matchAlerts(detail)).toEqual([
      '66 jalones por minuto',
      'en plena pelea: 2 sombreadores compilados · 0 texturas subidas · 1 hechiceros bajados',
    ]);
  });

  it('una o dos texturas chicas en plena pelea no avisan', () => {
    const detail = CALM.replace(
      'nada nuevo que preparar',
      '0 sombreadores compilados · 2 texturas subidas · 0 hechiceros bajados',
    );
    expect(matchAlerts(detail)).toEqual([]);
  });

  it('avisa la partida caída a la vista o abandonada (caja negra), no la cerrada afuera', () => {
    const fell = `Corte: la página se cayó a la vista, sin cerrarse · volvió a abrir 2 min después\n${CALM}`;
    expect(matchAlerts(fell)).toEqual(['la página se cayó en plena partida']);
    const left = `Corte: salió a mitad de partida\n${CALM}`;
    expect(matchAlerts(left)).toEqual(['salió a mitad de partida']);
    const closed = `Corte: se cerró o recargó, o el sistema la descartó fuera de la app\n${CALM}`;
    expect(matchAlerts(closed)).toEqual([]);
  });

  it('una partida muy corta no cuenta tirones por minuto', () => {
    const short = A35.replace('Duración 3:22', 'Duración 0:18');
    expect(matchAlerts(short)).not.toContain('38 tirones por minuto');
  });

  it('avisa la Sala atrasada y ordena de la más nueva a la más vieja', () => {
    expect(serverAlerts('Sala: reloj al día')).toEqual([]);
    const all = fluencyAlerts([
      { kind: 'rendimiento', at: '2026-12-05T05:14:22Z', room: 'DZJE', detail: A35 },
      { kind: 'rendimiento', at: '2026-12-05T05:14:23Z', room: 'DZJE', detail: CALM },
      {
        kind: 'servidor',
        at: '2026-12-06T00:00:00Z',
        room: 'AYGZ',
        message: 'Sala: reloj atrasado 188 veces (máx 221 ms)',
      },
    ]);
    expect(all.map((r) => r.room)).toEqual(['AYGZ', 'DZJE']);
    expect(all[0]?.alerts).toEqual(['reloj atrasado 188 veces (máx 221 ms)']);
  });
});
