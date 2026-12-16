import type { Wizard } from '@crisol/core';
import * as THREE from 'three';
import { shared } from './dispose';
import { uploadEarly } from './earlyUpload';
import { drawSign, type SignDef, type SignId, STATUS_SIGNS } from './statusIcons';

/** Lado de cada dibujo, en píxeles: el trazo fino necesita algo más que los dibujos rellenos. */
const TEXTURE_SIZE = 96;

/**
 * Un material por señal, compartido por todos los magos: armarlos al aparecer cada mago era
 * parte del tirón al empezar la partida (ver los anillos de `WizardView`). Las piezas que
 * aparecen y se van cambian de tamaño, no de transparencia, para poder compartirlo.
 */
const MATERIALS = new Map<SignId, THREE.SpriteMaterial>();

function materialFor(sign: SignDef): THREE.SpriteMaterial {
  let material = MATERIALS.get(sign.id);
  if (material) return material;
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_SIZE;
  canvas.height = TEXTURE_SIZE;
  const ctx = canvas.getContext('2d');
  if (ctx) drawSign(ctx, sign.id, TEXTURE_SIZE, 'world');
  const texture = shared(new THREE.CanvasTexture(canvas));
  texture.colorSpace = THREE.SRGBColorSpace;
  uploadEarly(texture);
  material = new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    depthTest: !sign.overlay,
    // La burbuja del escudo suma luz; las demás tapan, para que la nube de la ceguera se vea oscura.
    blending: sign.id === 'warded' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  MATERIALS.set(sign.id, material);
  return material;
}

/** Arma de una vez los materiales de todas las señales (en el menú, no en plena pelea). */
export function prepareStatusSigns(): void {
  for (const sign of STATUS_SIGNS) if (sign.motion !== 'none') materialFor(sign);
}

interface Shown {
  readonly sign: SignDef;
  readonly group: THREE.Group;
  readonly sprites: THREE.Sprite[];
  /** Cada mago desfasa sus señales, para que dos aturdidos no giren igual. */
  readonly phase: number;
}

const frac = (x: number): number => x - Math.floor(x);

/**
 * Las señales de estado sobre un mago: estrellas que giran si está aturdido, "Z" que suben si
 * duerme, gotas que caen si está empapado… Las piezas de cada señal se arman la primera vez
 * que el mago la necesita y después solo se muestran u ocultan.
 */
export class StatusSigns {
  readonly group = new THREE.Group();
  private readonly shown = new Map<SignId, Shown>();
  private readonly seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  /** `viewYaw`: hacia dónde mira la cámara, para que las señales de lado queden de frente. */
  update(wizard: Wizard, alive: boolean, timeSeconds: number, viewYaw: number): void {
    const statuses = wizard.statuses;
    for (const sign of STATUS_SIGNS) {
      if (sign.motion === 'none') continue;
      const on = alive && sign.statuses.some((s) => statuses[s] !== undefined);
      let view = this.shown.get(sign.id);
      if (!on) {
        if (view) view.group.visible = false;
        continue;
      }
      view ??= this.build(sign);
      view.group.visible = true;
      if (sign.motion === 'float') view.group.rotation.y = viewYaw;
      animate(view, timeSeconds);
    }
  }

  private build(sign: SignDef): Shown {
    const group = new THREE.Group();
    const material = materialFor(sign);
    const sprites: THREE.Sprite[] = [];
    for (let i = 0; i < sign.count; i++) {
      const sprite = new THREE.Sprite(material);
      sprite.scale.setScalar(sign.size);
      // Sobre el cuerpo: se dibuja después del mago y del tejido.
      sprite.renderOrder = sign.overlay ? 12 : 4;
      sprites.push(sprite);
      group.add(sprite);
    }
    this.group.add(group);
    const view: Shown = {
      sign,
      group,
      sprites,
      phase: frac(this.seed * 0.618 + sign.height * 0.37),
    };
    this.shown.set(sign.id, view);
    return view;
  }
}

function animate(view: Shown, time: number): void {
  const { sign, sprites, phase } = view;
  const n = sprites.length;
  for (let i = 0; i < n; i++) {
    const sprite = sprites[i];
    if (!sprite) continue;
    const slot = i / n;
    switch (sign.motion) {
      case 'orbit': {
        const angle = (slot + phase + time * sign.speed) * Math.PI * 2;
        // Las llamas laten; lo demás se mece apenas.
        const beat = sign.id === 'burning' ? 0.8 + 0.25 * Math.sin(time * 14 + i * 2.1) : 1;
        sprite.position.set(
          Math.cos(angle) * sign.radius,
          sign.height + Math.sin(time * 3 + i * 1.7) * 0.05,
          Math.sin(angle) * sign.radius,
        );
        sprite.scale.setScalar(sign.size * beat);
        break;
      }
      case 'rise':
      case 'fall': {
        const t = frac(time * sign.speed + slot + phase);
        const to = sign.to ?? sign.height;
        const angle = (slot + phase) * Math.PI * 2 + i * 0.9;
        // Las "Z" se corren de lado al subir; lo demás sale de su lugar alrededor del mago.
        const drift = sign.id === 'asleep' ? t * 0.35 : 0;
        sprite.position.set(
          Math.cos(angle) * sign.radius * (sign.id === 'asleep' ? t : 1) + drift,
          sign.height + (to - sign.height) * t,
          Math.sin(angle) * sign.radius * (sign.id === 'asleep' ? t : 1),
        );
        // Nace y se va achicándose: así no hace falta tocar la transparencia.
        const grow = Math.sin(Math.PI * t);
        sprite.scale.setScalar(sign.size * (sign.id === 'asleep' ? 0.5 + 0.5 * t : 1) * grow);
        break;
      }
      case 'float': {
        const pulse =
          sign.id === 'warded'
            ? 1 + 0.03 * Math.sin(time * 4)
            : sign.id === 'exposed'
              ? 1 + 0.12 * Math.sin(time * 6)
              : 1;
        sprite.position.set(sign.side ?? 0, sign.height + Math.sin(time * 2.4) * 0.06, 0);
        sprite.scale.setScalar(sign.size * pulse);
        break;
      }
      case 'none':
        break;
    }
  }
}
