import { describe, expect, it } from 'vitest';
import { announcePublic } from './sdp';

describe('announcePublic: la IP pública en la oferta de libdatachannel', () => {
  const sdp = [
    'v=0',
    'a=candidate:1 1 UDP 2114977791 10.188.0.2 40107 typ host',
    'a=candidate:2 1 UDP 2114977791 fe80::1 40107 typ host',
    'a=end-of-candidates',
  ].join('\r\n');

  it('suma un candidato igual con la IP pública por cada IPv4 interna', () => {
    const out = announcePublic(sdp, '34.176.182.249').split('\r\n');
    expect(out).toContain('a=candidate:1 1 UDP 2114977791 10.188.0.2 40107 typ host');
    expect(out).toContain('a=candidate:19 1 UDP 2114977790 34.176.182.249 40107 typ host');
    // IPv6 no se toca: la IP pública es IPv4.
    expect(out.filter((l) => l.includes('34.176.182.249'))).toHaveLength(1);
  });

  it('sin IP pública, o si ya es la misma, la deja igual', () => {
    expect(announcePublic(sdp, null)).toBe(sdp);
    expect(announcePublic(sdp, '10.188.0.2').split('\r\n')).toHaveLength(4);
  });
});
