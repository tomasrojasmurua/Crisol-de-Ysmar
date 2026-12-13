import { MAP_DECOR } from '@crisol/content';
import type { MapLayout, Obstacle } from '@crisol/core';
import * as THREE from 'three';
import { elementColor, glow } from '../palette';
import { createFireLights, type FireLights } from './fireLight';
import { matte } from './matte';
import { bySector, type PropPlacement, placeHash, propMesh } from './props';

/** Altura del piso de la cámara del farol (el modelo mide 2,6 m) y el color de su fuego. */
const LANTERN_FLAME_Y = 1.36;
const LANTERN_COLOR = new THREE.Color('#ff9a40');

/** Un número estable por obstáculo, para variar giro y forma sin azar. */
function hash(o: Obstacle, salt: number): number {
  const v = Math.sin(o.x * 12.9898 + o.z * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
}

/** Lo que la jungla necesita saber para no tapar al jugador. */
interface SeeThroughUniforms {
  readonly uJungleCamera: { value: THREE.Vector3 };
  readonly uJunglePlayer: { value: THREE.Vector3 };
  readonly uJungleActive: { value: number };
}

/**
 * Abre un hueco en la jungla entre la cámara y el jugador: lo que tapa la vista desaparece del
 * todo y solo el borde del hueco se trama. Las sombras no cambian.
 */
function seeThrough(material: THREE.Material, uniforms: SeeThroughUniforms): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uJunglePlayer;
        varying vec3 vJungleWorld;
        varying vec4 vJungleClip;
        varying vec4 vJunglePlayerClip;
        varying float vJungleAspect;`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 jungleWorld = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          jungleWorld = instanceMatrix * jungleWorld;
        #endif
        vJungleWorld = (modelMatrix * jungleWorld).xyz;
        vJungleClip = gl_Position;
        vJunglePlayerClip = projectionMatrix * viewMatrix * vec4(uJunglePlayer, 1.0);
        vJungleAspect = projectionMatrix[1][1] / projectionMatrix[0][0];`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vJungleWorld;
        varying vec4 vJungleClip;
        varying vec4 vJunglePlayerClip;
        varying float vJungleAspect;
        uniform float uJungleActive;`,
      )
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        // Solo lo que está delante del jugador y cerca de él en la pantalla: un círculo fijo
        // alrededor del mago, del mismo tamaño esté cerca o lejos el árbol.
        if (uJungleActive > 0.5 && vJungleClip.w < vJunglePlayerClip.w - 0.6) {
          vec2 offset = vJungleClip.xy / vJungleClip.w - vJunglePlayerClip.xy / vJunglePlayerClip.w;
          float away = length(offset * vec2(vJungleAspect, 1.0));
          float fade = (1.0 - smoothstep(0.38, 0.52, away)) * smoothstep(0.4, 1.2, vJungleWorld.y);
          // Adentro del círculo no queda nada; solo el borde se trama con un patrón ordenado
          // de 4×4, que se lee como un degradado y no como estática.
          ivec2 cell = ivec2(gl_FragCoord.xy) & 3;
          const float bayer[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
          if (fade > (bayer[cell.y * 4 + cell.x] + 0.5) / 16.0) discard;
        }`,
      );
  };
}

/**
 * Pinta la malla con un degradado de abajo hacia arriba (colores por vértice): la base queda en
 * sombra y la punta recibe la luna. No agrega luces ni llamadas de dibujo.
 */
function shadeByHeight(
  geometry: THREE.BufferGeometry,
  bottom: number,
  top: number,
  moss?: { readonly color: THREE.Color; readonly amount: number },
): THREE.BufferGeometry {
  geometry.computeBoundingBox();
  const box = geometry.boundingBox as THREE.Box3;
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const colors = new Float32Array(position.count * 3);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const t = (position.getY(i) - box.min.y) / Math.max(1e-3, box.max.y - box.min.y);
    const light = bottom + (top - bottom) * t * t;
    color.setRGB(light, light, light);
    // El musgo cubre lo que mira hacia arriba.
    if (moss && normal) color.lerp(moss.color, Math.max(0, normal.getY(i)) * moss.amount);
    color.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

/** Tres verdes de copa: así el bosque no parece un solo árbol copiado. */
const CROWN_TINTS = ['#ffffff', '#c9e6b0', '#a9d6d2'].map((c) => new THREE.Color(c));
/** Tonos para las piezas de Meshy: multiplican su textura, así que todos son claros. */
const LEAF_TINTS = ['#ffffff', '#dde8cf', '#cfe0dc', '#e8e2cf'].map((c) => new THREE.Color(c));
const STONE_TINTS = ['#ffffff', '#e6e1da', '#d9dbe0'].map((c) => new THREE.Color(c));
const BUSH_COUNT = 45;
/** En cuántas tajadas van los árboles (ver `bySector`). */
const TREE_SECTORS = 4;

/**
 * Dónde van las matas de helechos: entre los árboles, lejos de los senderos, los claros y los
 * obstáculos (para que no queden metidas dentro de un tronco o una roca).
 */
function bushSpots(map: MapLayout): { x: number; z: number }[] {
  const spots: { x: number; z: number }[] = [];
  const from = MAP_DECOR.plazaRadius + 1.5;
  const to = Math.sqrt(map.obstacles.reduce((m, o) => Math.max(m, o.x * o.x + o.z * o.z), 0));
  for (let k = 0; spots.length < BUSH_COUNT && k < BUSH_COUNT * 20; k++) {
    const angle = placeHash(k, 1, 11) * Math.PI * 2;
    const r = from + placeHash(k, 2, 12) * (to - from);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const onPath = MAP_DECOR.pathAngles.some((a) => {
      const t = Math.max(0, x * Math.cos(a) + z * Math.sin(a));
      return Math.hypot(x - Math.cos(a) * t, z - Math.sin(a) * t) < MAP_DECOR.pathHalfWidth + 0.6;
    });
    const onRing = r > MAP_DECOR.ringPath.from - 0.6 && r < MAP_DECOR.ringPath.to + 0.6;
    const inCamp = map.camps.some((c) => Math.hypot(x - c.x, z - c.z) < 4.5);
    const inside = map.obstacles.some((o) => Math.hypot(x - o.x, z - o.z) < o.radius + 0.5);
    if (!onPath && !onRing && !inCamp && !inside) spots.push({ x, z });
  }
  return spots;
}

/** Muchas copias de una malla en una sola llamada de dibujo. */
function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  items: readonly Obstacle[],
  place: (o: Obstacle, matrix: THREE.Matrix4) => void,
): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, items.length));
  const matrix = new THREE.Matrix4();
  const originals: THREE.Matrix4[] = [];
  items.forEach((o, i) => {
    place(o, matrix);
    mesh.setMatrixAt(i, matrix);
    originals.push(matrix.clone());
  });
  mesh.userData.originals = originals;
  mesh.count = items.length;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

/**
 * La jungla alrededor del Crisol: árboles retorcidos, rocas y ruinas, todos dibujados con
 * mallas instanciadas para que el celular los mueva sin esfuerzo. Los campamentos son claros
 * con un círculo en el suelo del color de su elemento.
 */
export class JungleView {
  readonly group = new THREE.Group();
  private readonly campMaterials: THREE.MeshBasicMaterial[] = [];
  private lanternFires: FireLights | null = null;
  private readonly uniforms: SeeThroughUniforms = {
    uJungleCamera: { value: new THREE.Vector3() },
    uJunglePlayer: { value: new THREE.Vector3() },
    uJungleActive: { value: 0 },
  };

  /** Los árboles de la jungla, en el orden de sus instancias, y las copas que se queman. */
  private trees: readonly Obstacle[] = [];
  private readonly crowns: THREE.InstancedMesh[] = [];
  private burnedCount = 0;
  private readonly hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(map: MapLayout) {
    const trees = map.obstacles.filter((o) => o.kind === 'tree');
    const rocks = map.obstacles.filter((o) => o.kind === 'rock');
    const ruins = map.obstacles.filter((o) => o.kind === 'ruin');
    const position = new THREE.Vector3();
    const quaternion = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    // Árboles: tronco oscuro y copa en capas, verde muy apagado para que la magia resalte.
    const trunk = shadeByHeight(new THREE.CylinderGeometry(0.16, 0.3, 2.6, 7), 0.45, 1.15);
    trunk.translate(0, 1.3, 0);
    const bark = matte({ color: '#5a4836', vertexColors: true });
    this.trees = trees;
    // Las piezas de polígonos simples quedan mientras bajan las de Meshy (ver `props.ts`).
    const simpleTrees: THREE.Object3D[] = [];
    const simpleRocks: THREE.Object3D[] = [];
    const simpleRuins: THREE.Object3D[] = [];
    const trunks = instanced(trunk, bark, trees, (o, m) => {
      const s = o.radius / 0.7;
      quaternion.setFromAxisAngle(up, hash(o, 1) * Math.PI * 2);
      m.compose(position.set(o.x, 0, o.z), quaternion, scale.set(s, 0.9 + hash(o, 2) * 0.5, s));
    });
    simpleTrees.push(trunks);
    this.group.add(trunks);
    const crown = shadeByHeight(new THREE.ConeGeometry(1.5, 2.4, 7), 0.3, 1.6);
    crown.translate(0, 3.4, 0);
    const crownTop = shadeByHeight(new THREE.ConeGeometry(1.05, 1.9, 7), 0.5, 1.9);
    crownTop.translate(0, 4.6, 0);
    const leaves = matte({ color: '#3f6a4c', flatShading: true, vertexColors: true });
    for (const geometry of [crown, crownTop]) {
      const mesh = instanced(geometry, leaves, trees, (o, m) => {
        const s = (o.radius / 0.7) * (0.85 + hash(o, 3) * 0.35);
        const h = 0.9 + hash(o, 2) * 0.5;
        quaternion.setFromAxisAngle(up, hash(o, 4) * Math.PI * 2);
        m.compose(position.set(o.x, 0, o.z), quaternion, scale.set(s, h, s));
      });
      trees.forEach((o, i) => {
        const tint = CROWN_TINTS[Math.floor(hash(o, 12) * CROWN_TINTS.length)] as THREE.Color;
        mesh.setColorAt(i, tint);
      });
      simpleTrees.push(mesh);
      this.group.add(this.track(mesh, null));
    }

    // Rocas: piedras facetadas, achatadas y giradas.
    const mossColor = new THREE.Color('#7f9a5a');
    const rockGeometry = shadeByHeight(new THREE.DodecahedronGeometry(1, 0), 0.55, 1.1, {
      color: mossColor,
      amount: 0.7,
    });
    const stone = matte({ color: '#5a5650', flatShading: true, vertexColors: true });
    const rockMesh = instanced(rockGeometry, stone, rocks, (o, m) => {
      const tilt = new THREE.Euler(hash(o, 5) * 0.4, hash(o, 6) * Math.PI * 2, hash(o, 7) * 0.4);
      quaternion.setFromEuler(tilt);
      const h = o.radius * (0.6 + hash(o, 8) * 0.5);
      m.compose(position.set(o.x, h * 0.45, o.z), quaternion, scale.set(o.radius, h, o.radius));
    });
    simpleRocks.push(rockMesh);
    this.group.add(rockMesh);

    // Ruinas: columnas quebradas de la ciudad antigua, de distinta altura.
    const column = shadeByHeight(new THREE.CylinderGeometry(0.8, 0.9, 1, 10), 0.5, 1.1);
    column.translate(0, 0.5, 0);
    const ruinStone = matte({ color: '#6a635a', vertexColors: true });
    const columns = instanced(column, ruinStone, ruins, (o, m) => {
      quaternion.setFromAxisAngle(up, hash(o, 9) * Math.PI);
      const s = o.radius;
      m.compose(position.set(o.x, 0, o.z), quaternion, scale.set(s, 1.4 + hash(o, 10) * 3.2, s));
    });
    const capital = shadeByHeight(new THREE.BoxGeometry(2.1, 0.35, 2.1), 1, 1, {
      color: mossColor,
      amount: 0.6,
    });
    const capitals = instanced(capital, ruinStone, ruins, (o, m) => {
      const h = 1.4 + hash(o, 10) * 3.2;
      quaternion.setFromEuler(new THREE.Euler(hash(o, 11) * 0.25, hash(o, 9) * Math.PI, 0));
      m.compose(position.set(o.x, h + 0.1, o.z), quaternion, scale.set(o.radius, 1, o.radius));
    });
    simpleRuins.push(columns, capitals);
    this.group.add(columns, capitals);

    for (const material of [bark, leaves, stone, ruinStone]) seeThrough(material, this.uniforms);
    this.addProps(trees, rocks, ruins, map, { simpleTrees, simpleRocks, simpleRuins });

    // Campamentos: un círculo rúnico tenue y piedras que brillan del color del elemento.
    const ringGeometry = new THREE.RingGeometry(3.3, 3.6, 48);
    // Las piedras de todos los campamentos van en una sola malla instanciada.
    const stones = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.18),
      new THREE.MeshBasicMaterial(),
      map.camps.length * 4,
    );
    const matrix = new THREE.Matrix4();
    map.camps.forEach((camp, c) => {
      const color = elementColor(camp.element);
      const material = new THREE.MeshBasicMaterial({
        color: glow(color, 0.9),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      });
      this.campMaterials.push(material);
      const ring = new THREE.Mesh(ringGeometry, material);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(camp.x, 0.03, camp.z);
      this.group.add(ring);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
        matrix.compose(
          position.set(camp.x + Math.cos(a) * 3.45, 0.25, camp.z + Math.sin(a) * 3.45),
          quaternion.identity(),
          scale.set(1, 1.6, 1),
        );
        stones.setMatrixAt(c * 4 + k, matrix);
        stones.setColorAt(c * 4 + k, glow(color, 1.8));
      }
    });
    this.group.add(stones);

    // Kit v2: un altar bajo al centro de cada campamento (un estrado de 12 cm, para que las
    // bestias no se hundan) y unas ofrendas justo afuera del círculo, entre dos piedras.
    if (map.camps.length > 0) {
      const up = new THREE.Vector3(0, 1, 0);
      this.group.add(
        propMesh(
          'altar',
          'altar',
          map.camps.map((camp) => ({
            matrix: new THREE.Matrix4().compose(
              new THREE.Vector3(camp.x, 0, camp.z),
              new THREE.Quaternion().setFromAxisAngle(up, placeHash(camp.x, camp.z, 41) * Math.PI),
              new THREE.Vector3(0.8, 0.12, 0.8),
            ),
          })),
          { castShadow: false },
        ),
        propMesh(
          'ofrendas',
          'ofrendas',
          map.camps.map((camp) => {
            const a = Math.floor(placeHash(camp.x, camp.z, 42) * 4) * (Math.PI / 2);
            return {
              matrix: new THREE.Matrix4().compose(
                new THREE.Vector3(camp.x + Math.cos(a) * 4.3, 0, camp.z + Math.sin(a) * 4.3),
                new THREE.Quaternion().setFromAxisAngle(up, -a - Math.PI / 2),
                new THREE.Vector3(1, 1, 1),
              ),
            };
          }),
          { castShadow: false },
        ),
      );
    }
  }

  /**
   * Anota una copa que el Incendio forestal puede quemar. `treeIndices` dice a qué árbol es cada
   * copia (null: una copia por árbol, en orden).
   */
  private track(
    mesh: THREE.InstancedMesh,
    treeIndices: readonly number[] | null,
  ): THREE.InstancedMesh {
    mesh.userData.treeIndices = treeIndices ?? this.trees.map((_, i) => i);
    this.crowns.push(mesh);
    return mesh;
  }

  /**
   * Las piezas de Meshy: dos árboles, dos rocas, el pilar roto y matas de helechos. Cada copia
   * con su giro, su tamaño y un tono apenas distinto, así no se ven calcadas; repetir una pieza
   * no cuesta nada (todas sus copias son una llamada de dibujo).
   */
  private addProps(
    trees: readonly Obstacle[],
    rocks: readonly Obstacle[],
    ruins: readonly Obstacle[],
    map: MapLayout,
    simple: {
      readonly simpleTrees: THREE.Object3D[];
      readonly simpleRocks: THREE.Object3D[];
      readonly simpleRuins: THREE.Object3D[];
    },
  ): void {
    const see = (material: THREE.Material): void => seeThrough(material, this.uniforms);
    const up = new THREE.Vector3(0, 1, 0);
    const place = (
      o: { x: number; z: number },
      size: number,
      salt: number,
      tints: readonly THREE.Color[],
    ): PropPlacement => {
      const turn = new THREE.Quaternion().setFromAxisAngle(
        up,
        placeHash(o.x, o.z, salt) * Math.PI * 2,
      );
      const tint = tints[Math.floor(placeHash(o.x, o.z, salt + 1) * tints.length)];
      return {
        matrix: new THREE.Matrix4().compose(
          new THREE.Vector3(o.x, 0, o.z),
          turn,
          new THREE.Vector3(size, size * (0.92 + placeHash(o.x, o.z, salt + 2) * 0.16), size),
        ),
        ...(tint ? { tint } : {}),
      };
    };

    // Árboles (kit v2, ver `docs/arte/arena.md`): el retorcido, con su losa, solo alrededor de la
    // plaza; en la jungla, el grande (la losa en medio de un sendero no se veía bien). El tamaño
    // sigue al del obstáculo. Van por tajadas (ver `bySector`): así solo se dibujan los que caen
    // en cuadro.
    const kinds = ['arbol-jungla-2', 'arbol-torcido-2'] as const;
    const twisted = (o: Obstacle): boolean =>
      Math.hypot(o.x, o.z) < MAP_DECOR.plazaRadius + 7 && placeHash(o.x, o.z, 3) < 0.6;
    kinds.forEach((kind, k) => {
      const mine: number[] = [];
      trees.forEach((o, i) => {
        if (twisted(o) === (k === 1)) mine.push(i);
      });
      const fallback = k === 0 ? simple.simpleTrees : [];
      for (const chunk of bySector(mine, (i) => trees[i] as Obstacle, TREE_SECTORS)) {
        const placements = chunk.map((i) => {
          const o = trees[i] as Obstacle;
          return place(o, (o.radius / 0.7) * (0.85 + placeHash(o.x, o.z, 4) * 0.3), 5, LEAF_TINTS);
        });
        // Solo el tronco da sombra: las copas son muchos triángulos y la sombra de un tronco
        // ya ancla el árbol al suelo.
        this.group.add(propMesh(kind, 'tronco', placements, { fallback, onMaterial: see }));
        this.group.add(
          this.track(
            propMesh(kind, 'copa', placements, {
              castShadow: false,
              // Horneadas, las copas son masas cerradas: ya no hace falta dibujar la cara de atrás.
              doubleSided: false,
              onMaterial: see,
            }),
            chunk,
          ),
        );
      }
    });

    // Rocas: el grupo de tres y la roca alta, alternadas.
    (['rocas', 'rocas-b'] as const).forEach((kind, k) => {
      const placements = rocks
        .filter((o) => Math.floor(placeHash(o.x, o.z, 6) * 2) === k)
        .map((o) => place(o, o.radius * (k === 0 ? 1 : 1.2), 7, STONE_TINTS));
      const fallback = k === 0 ? simple.simpleRocks : [];
      this.group.add(propMesh(kind, kind, placements, { fallback, onMaterial: see }));
    });

    // Ruinas: en la plaza (las chicas), el farol de piedra del kit v2 mirando al centro; afuera,
    // el pilar roto, del ancho del obstáculo.
    const lantern = (o: Obstacle): boolean => o.radius < 1;
    const UP = new THREE.Vector3(0, 1, 0);
    this.group.add(
      propMesh(
        'pilar-roto',
        'pilar-roto',
        ruins.filter((o) => !lantern(o)).map((o) => place(o, o.radius * 1.05, 8, STONE_TINTS)),
        { fallback: simple.simpleRuins, onMaterial: see },
      ),
      propMesh(
        'farol',
        'farol',
        ruins.filter(lantern).map((o) => ({
          matrix: new THREE.Matrix4().compose(
            new THREE.Vector3(o.x, 0, o.z),
            new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(-o.x, -o.z)),
            new THREE.Vector3(1, 1, 1),
          ),
        })),
        { onMaterial: see },
      ),
    );
    // Los faroles encendidos: una llamita cálida en la cámara de piedra y su charco de luz en
    // las losas. Sin luces reales; una sola malla para los seis.
    this.lanternFires = createFireLights(
      ruins.filter(lantern).map((o) => ({
        position: new THREE.Vector3(o.x, LANTERN_FLAME_Y, o.z),
        color: LANTERN_COLOR,
        width: 0.32,
        height: 0.5,
        halo: 1.6,
        pool: { size: 5, y: 0.04 },
      })),
    );
    this.group.add(this.lanternFires.mesh);

    // Matas de helechos entre los árboles: solo de adorno (no estorban el paso).
    if (trees.length > 0) {
      const spots = bushSpots(map);
      this.group.add(
        propMesh(
          'helechos',
          'helechos',
          spots.map((o) => place(o, 0.8 + placeHash(o.x, o.z, 9) * 0.6, 10, LEAF_TINTS)),
          { castShadow: false, doubleSided: true, onMaterial: see },
        ),
      );
    }
  }

  /**
   * El Incendio forestal: los árboles quemados pierden la copa y quedan como troncos negros.
   * Con la lista vacía (ronda nueva) la jungla vuelve entera.
   */
  setBurned(burned: readonly { x: number; z: number }[]): void {
    if (burned.length === this.burnedCount) return;
    const restore = burned.length < this.burnedCount;
    this.burnedCount = burned.length;
    const gone = new Set(burned.map((b) => `${b.x},${b.z}`));
    for (const mesh of this.crowns) {
      const original = mesh.userData.originals as THREE.Matrix4[];
      const treeIndices = mesh.userData.treeIndices as number[];
      treeIndices.forEach((treeIndex, i) => {
        const o = this.trees[treeIndex];
        if (!o) return;
        const isGone = gone.has(`${o.x},${o.z}`);
        if (!isGone && !restore) return;
        mesh.setMatrixAt(i, isGone ? this.hidden : (original[i] ?? this.hidden));
        mesh.instanceMatrix.needsUpdate = true;
      });
    }
  }

  /** `player` en null (menú, Vestidor) deja la jungla entera. */
  update(
    timeSeconds: number,
    camera: THREE.Vector3,
    player: { x: number; z: number } | null,
  ): void {
    this.uniforms.uJungleActive.value = player ? 1 : 0;
    this.uniforms.uJungleCamera.value.copy(camera);
    if (player) this.uniforms.uJunglePlayer.value.set(player.x, 1.1, player.z);
    this.lanternFires?.update(timeSeconds);
    this.campMaterials.forEach((material, i) => {
      material.opacity = 0.35 + 0.12 * Math.sin(timeSeconds * 1.3 + i);
    });
  }
}
