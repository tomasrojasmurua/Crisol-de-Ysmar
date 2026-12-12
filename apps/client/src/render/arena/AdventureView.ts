import type { AdventureZone } from '@crisol/content';
import type { MatchState, Vec2 } from '@crisol/core';
import * as THREE from 'three';

/** Cuánto tarda un velo en abrirse o cerrarse, en segundos. */
const FADE_S = 0.5;
/** El hilo que guía: cuántas cuentas de luz, a qué distancia una de otra y a qué velocidad corren. */
const GUIDE_BEADS = 14;
const GUIDE_GAP = 0.9;
const GUIDE_SPEED = 1.4;
/** Las cuentas empiezan un poco delante de tus pies. */
const GUIDE_START = 1.1;

/**
 * Lo propio de una zona de la aventura, con figuras provisorias mientras llegan los modelos de
 * Meshy: los velos de sombra que cierran el paso (se abren con Umbra), las cosas que se recogen
 * (una chispa que gira), los ojos que vigilan y la salida (un anillo en el suelo que se enciende cuando deja pasar).
 * Pocas mallas y sin luces propias: no le quita nada a la partida.
 */
export class AdventureView {
  readonly group = new THREE.Group();
  private readonly veils: { readonly mesh: THREE.Mesh; readonly id: number; open: number }[] = [];
  private readonly pickups = new Map<string, THREE.Mesh>();
  private readonly exit: THREE.Mesh;
  private readonly exitMaterial: THREE.MeshBasicMaterial;
  private readonly veilMaterial: THREE.MeshBasicMaterial;
  private readonly pickupGeometry = new THREE.OctahedronGeometry(0.28);
  private readonly pickupMaterial = new THREE.MeshBasicMaterial({ color: '#e8d6a8' });
  private readonly beads: THREE.Mesh[] = [];

  constructor(zone: AdventureZone) {
    const { map, pickups, exit, watchers } = zone;
    // Las grietas: negro hondo con un resplandor violeta en el borde, como el arte del prólogo.
    for (const chasm of zone.chasms ?? []) {
      const hole = new THREE.Mesh(
        new THREE.PlaneGeometry(chasm.width, chasm.depth),
        new THREE.MeshBasicMaterial({ color: '#040308' }),
      );
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(chasm.x, 0.035, chasm.z);
      const glow = new THREE.Mesh(
        new THREE.PlaneGeometry(chasm.width + 1.6, chasm.depth + 1.6),
        new THREE.MeshBasicMaterial({
          color: '#5b3a9e',
          transparent: true,
          opacity: 0.35,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      glow.rotation.x = -Math.PI / 2;
      glow.position.set(chasm.x, 0.03, chasm.z);
      this.group.add(glow, hole);
    }
    this.veilMaterial = new THREE.MeshBasicMaterial({
      color: '#2a1d44',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    for (const [id, spec] of (map.mechanisms ?? []).entries()) {
      if (spec.kind !== 'veil') continue;
      const geometry = new THREE.CylinderGeometry(spec.radius, spec.radius, 2.6, 20, 1, true);
      const mesh = new THREE.Mesh(geometry, this.veilMaterial.clone());
      mesh.position.set(spec.x, 1.3, spec.z);
      this.group.add(mesh);
      this.veils.push({ mesh, id, open: 0 });
    }
    for (const pickup of pickups) {
      const mesh = new THREE.Mesh(this.pickupGeometry, this.pickupMaterial);
      mesh.position.set(pickup.pos.x, 0.7, pickup.pos.z);
      this.group.add(mesh);
      this.pickups.set(pickup.item, mesh);
    }
    // Los ojos de piedra: un ojo pálido y, en el suelo, hasta dónde ven.
    for (const watcher of watchers) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 12, 8),
        new THREE.MeshBasicMaterial({ color: '#e9dfc0' }),
      );
      eye.position.set(watcher.pos.x, 1.4, watcher.pos.z);
      const sight = new THREE.Mesh(
        new THREE.CircleGeometry(watcher.range, 40),
        new THREE.MeshBasicMaterial({
          color: '#e9dfc0',
          transparent: true,
          opacity: 0.07,
          depthWrite: false,
        }),
      );
      sight.rotation.x = -Math.PI / 2;
      sight.position.set(watcher.pos.x, 0.02, watcher.pos.z);
      this.group.add(eye, sight);
    }
    this.exitMaterial = new THREE.MeshBasicMaterial({
      color: '#d8bf8a',
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
    });
    this.exit = new THREE.Mesh(
      new THREE.RingGeometry(exit.radius * 0.8, exit.radius, 40),
      this.exitMaterial,
    );
    const beadGeometry = new THREE.SphereGeometry(0.09, 8, 6);
    const beadMaterial = new THREE.MeshBasicMaterial({ color: '#b48cff' });
    for (let i = 0; i < GUIDE_BEADS; i++) {
      const bead = new THREE.Mesh(beadGeometry, beadMaterial);
      bead.visible = false;
      this.beads.push(bead);
      this.group.add(bead);
    }
    this.exit.rotation.x = -Math.PI / 2;
    this.exit.position.set(exit.pos.x, 0.03, exit.pos.z);
    this.group.add(this.exit);
  }

  /** Cada cuadro: qué velos están abiertos, qué cosas siguen ahí y si la salida deja pasar. */
  update(
    state: Readonly<MatchState>,
    inSight: ReadonlySet<string>,
    exitOpen: boolean,
    elapsed: number,
    delta: number,
  ): void {
    for (const veil of this.veils) {
      const on = state.mechanisms?.[veil.id]?.on === true;
      const target = on ? 1 : 0;
      const step = delta / FADE_S;
      veil.open = Math.max(0, Math.min(1, veil.open + (target > veil.open ? step : -step)));
      const material = veil.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 0.85 * (1 - veil.open);
      veil.mesh.visible = veil.open < 1;
      veil.mesh.rotation.y = elapsed * 0.4;
    }
    for (const [item, mesh] of this.pickups) {
      mesh.visible = inSight.has(item);
      mesh.rotation.y = elapsed * 1.6;
      mesh.position.y = 0.7 + Math.sin(elapsed * 2.2) * 0.08;
    }
    this.exitMaterial.opacity = exitOpen ? 0.55 + Math.sin(elapsed * 2.4) * 0.15 : 0.12;
  }

  /**
   * El hilo violeta que corre por el suelo hacia lo que sigue: cuentas de luz que avanzan por el
   * camino y se achican al final. Sin camino, no se ve.
   */
  guide(path: readonly Vec2[], from: Vec2, elapsed: number): void {
    const points = path.length > 1 ? [from, ...path.slice(1)] : [];
    let length = 0;
    for (let i = 1; i < points.length; i++) length += dist(points[i - 1], points[i]);
    const shift = (elapsed * GUIDE_SPEED) % GUIDE_GAP;
    for (const [i, bead] of this.beads.entries()) {
      const at = GUIDE_START + i * GUIDE_GAP + shift;
      const pos = at < length ? along(points, at) : null;
      bead.visible = pos !== null;
      if (!pos) continue;
      const fade = 1 - i / GUIDE_BEADS;
      bead.position.set(pos.x, 0.12 + Math.sin(elapsed * 3 + i) * 0.03, pos.z);
      bead.scale.setScalar(0.5 + fade * 0.8);
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        node.geometry.dispose();
        (node.material as THREE.Material).dispose();
      }
    });
  }
}

function dist(a: Vec2 | undefined, b: Vec2 | undefined): number {
  return a && b ? Math.hypot(a.x - b.x, a.z - b.z) : 0;
}

/** El punto a esa distancia a lo largo del camino. */
function along(points: readonly Vec2[], at: number): Vec2 | null {
  let left = at;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    const d = dist(a, b);
    if (left <= d && d > 0) {
      const t = left / d;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    left -= d;
  }
  return null;
}
