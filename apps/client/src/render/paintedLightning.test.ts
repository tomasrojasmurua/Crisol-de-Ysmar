/**
 * Los tubos del rayo se reescriben donde están en cada salto (antes se armaba un tubo nuevo
 * por trazo varias veces por segundo). Se revisa que el tubo quede bien armado y que el grupo
 * reuse sus mallas.
 */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addTube, clearBolt, jaggedPath, writeBoltTube } from './paintedLightning';

const material = new THREE.MeshBasicMaterial();

function bolt(seed: number): THREE.Vector3[] {
  return jaggedPath(new THREE.Vector3(0, 1, 0), new THREE.Vector3(6, 1.5, 2), 8, 0.5, seed);
}

describe('tubos del rayo', () => {
  it('las caras miran hacia afuera y las normales también', () => {
    const geometry = writeBoltTube(new THREE.BufferGeometry(), bolt(3), 0.2, 0.3);
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const index = geometry.getIndex();
    expect(index).not.toBeNull();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const n = new THREE.Vector3();
    const face = new THREE.Vector3();
    let outward = 0;
    let faces = 0;
    for (let i = 0; i < (index?.count ?? 0); i += 3) {
      a.fromBufferAttribute(position, index?.getX(i) ?? 0);
      b.fromBufferAttribute(position, index?.getX(i + 1) ?? 0);
      c.fromBufferAttribute(position, index?.getX(i + 2) ?? 0);
      if (b.clone().sub(a).cross(c.clone().sub(a)).lengthSq() < 1e-12) continue;
      face.subVectors(b, a).cross(c.clone().sub(a));
      n.fromBufferAttribute(normal, index?.getX(i) ?? 0);
      faces++;
      if (face.dot(n) > 0) outward++;
    }
    expect(faces).toBeGreaterThan(0);
    expect(outward / faces).toBeGreaterThan(0.95);
    for (let k = 0; k < position.count; k++) {
      expect(Number.isFinite(position.getX(k) + position.getY(k) + position.getZ(k))).toBe(true);
    }
    expect(geometry.boundingSphere?.radius ?? 0).toBeGreaterThan(2);
  });

  it('el grupo reusa sus mallas y geometrías en cada salto', () => {
    const group = new THREE.Group();
    clearBolt(group);
    addTube(group, bolt(1), 0.1, 0.2, material);
    addTube(group, bolt(2), 0.2, 0.2, material);
    const meshes = [...group.children];
    const geometries = meshes.map((mesh) => (mesh as THREE.Mesh).geometry);
    const before = geometries[0]?.getAttribute('position').getX(5);
    clearBolt(group);
    addTube(group, bolt(9), 0.1, 0.2, material);
    expect(group.children).toEqual(meshes);
    expect((group.children[0] as THREE.Mesh).geometry).toBe(geometries[0]);
    expect(geometries[0]?.getAttribute('position').getX(5)).not.toBe(before);
    expect(group.children.map((child) => child.visible)).toEqual([true, false]);
  });
});
