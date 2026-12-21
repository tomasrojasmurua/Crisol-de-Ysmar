import { createMatch, type ElementId, type GameRules, type Wizard } from '@crisol/core';
import * as THREE from 'three';
import { gpuInfo } from '../platform/gpuTier';
import { CAMP_LIGHTS, type CampLight, STUDIO_LIGHT } from './campLight';
import { PORTRAIT_LIGHTING, type WizardLook, WizardView } from './WizardView';
import { skinnedWizardsLoaded } from './wizard/SkinnedWizard';

/**
 * Tu mago en el menú: una escena aparte que se dibuja solo en su recuadro. Lo ilumina su
 * campamento (la fogata, los faroles, el contraluz de la magia de la aldea, los relámpagos) y
 * proyecta una sombra suave en el suelo, así parece parado en la pintura y no pegado encima.
 */
/** Giro fijo del mago en el retrato (radianes): de tres cuartos, hacia el centro de la pantalla. */
const PORTRAIT_TURN = 0.45;

export class MenuPortrait {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 0.7, 0.1, 30);
  private view: WizardView | null = null;
  private wizard: Wizard | null = null;
  private lookKey = '';
  private readonly backdrop = new THREE.Color('#0d0b14');
  /** Lo que mide el lienzo, para no pedírselo a la página en cada cuadro. */
  private readonly canvasSize = new THREE.Vector2();
  /** La pintura del campamento, para dibujarla detrás del mago (ver `PortraitBackdrop`). */
  private painting: { url: string; texture: THREE.Texture } | null = null;

  private readonly ambient = new THREE.HemisphereLight();
  private readonly key = new THREE.DirectionalLight();
  private readonly rim = new THREE.DirectionalLight();
  private readonly flashColor = new THREE.Color('#dce9ff');
  /**
   * El retrato se dibuja aparte, con bordes suavizados y a la resolución del celular (hasta 2
   * píxeles por punto), y después se pega en su recuadro: dibujado directo en la pantalla salía
   * pixelado y con bordes en escalera.
   */
  private readonly target = new THREE.WebGLRenderTarget(1, 1, {
    samples: 4,
    type: THREE.HalfFloatType,
  });
  private readonly blit = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.MeshBasicMaterial({ map: this.target.texture, depthTest: false, depthWrite: false }),
  );
  private readonly blitScene = new THREE.Scene().add(this.blit);
  private readonly blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(private readonly rules: GameRules) {
    this.key.position.set(-2, 3, 3);
    this.rim.position.set(3.2, 2, -2);
    this.scene.add(this.ambient, this.key, this.rim, groundShadow(rules.wizard.radius));
    this.camera.position.set(0, 1.25, 5.4);
    this.camera.lookAt(0, 1.0, 0);
  }

  /** La luz del campamento, con su titileo y el relámpago que aclara el contraluz. */
  private light(light: CampLight, time: number, flash: number): void {
    const flicker =
      1 + light.flicker * (0.6 * Math.sin(time * 9.1) + 0.4 * Math.sin(time * 23.7 + 1.3));
    this.ambient.color.set(light.sky);
    this.ambient.groundColor.set(light.ground);
    this.ambient.intensity = light.ambient * (1 + flash * 0.8);
    this.key.color.set(light.key);
    this.key.intensity = light.keyStrength * flicker;
    this.rim.color.set(light.rim).lerp(this.flashColor, flash);
    this.rim.intensity = light.rimStrength * (1 + flash * 2.5);
  }

  setLook(look: WizardLook): void {
    // Si el Errante bajó después de armar el retrato, se vuelve a armar con él.
    const key = `${JSON.stringify(look)}|${skinnedWizardsLoaded()}`;
    if (key === this.lookKey) return;
    this.lookKey = key;
    this.view?.dispose();
    const state = createMatch(
      { seed: 1, deathRule: 'out', wizards: [{ team: 0, spawn: { x: 0, z: 0 } }] },
      this.rules,
    );
    this.wizard = state.wizards[0] ?? null;
    this.view = new WizardView(look, this.rules, PORTRAIT_LIGHTING);
    this.view.showRing = false;
    this.scene.add(this.view.group);
  }

  /**
   * Dibuja el mago en el recuadro `rect` (en píxeles CSS de la ventana). Con `backdrop`, detrás
   * va el mismo pedazo de la pintura del campamento que hay alrededor del recuadro: así el mago
   * queda parado en el campamento, sin marco ni sombra de otro color.
   */
  render(
    renderer: THREE.WebGLRenderer,
    rect: DOMRect,
    timeSeconds: number,
    deltaSeconds: number,
    backdrop: PortraitBackdrop | null = null,
  ): void {
    const view = this.view;
    const wizard = this.wizard;
    if (!view || !wizard || rect.width < 2 || rect.height < 2) return;
    view.update(wizard, 0, 0, timeSeconds, deltaSeconds, this.rules);
    const camp = backdrop ? CAMP_LIGHTS[backdrop.school] : STUDIO_LIGHT;
    this.light(camp, timeSeconds, backdrop?.flash ?? 0);
    // Quieto y de tres cuartos, mirando hacia el centro: parte del cuadro, no un maniquí que gira.
    view.group.rotation.y = PORTRAIT_TURN;
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();

    // El tamaño que el lienzo ya tiene guardado: leer `clientHeight` en cada cuadro obligaba a
    // recalcular el diseño de la página.
    const { x: canvasWidth, y: height } = renderer.getSize(this.canvasSize);
    const y = height - rect.bottom;
    const previousClear = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    const ratio = Math.min(window.devicePixelRatio || 1, gpuInfo().modest ? 1.5 : 2);
    const width = Math.max(1, Math.round(rect.width * ratio));
    const tall = Math.max(1, Math.round(rect.height * ratio));
    if (this.target.width !== width || this.target.height !== tall)
      this.target.setSize(width, tall);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(this.backdrop, 1);
    renderer.clear();
    this.scene.background = this.paintingFor(backdrop, rect);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(null);
    renderer.setScissorTest(true);
    renderer.setScissor(rect.left, y, rect.width, rect.height);
    renderer.setViewport(rect.left, y, rect.width, rect.height);
    renderer.render(this.blitScene, this.blitCamera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, canvasWidth, height);
    renderer.setClearColor(previousClear, previousAlpha);
  }

  /** La pintura recortada al recuadro, o null si no hay campamento o aún no carga. */
  private paintingFor(backdrop: PortraitBackdrop | null, rect: DOMRect): THREE.Texture | null {
    if (!backdrop || backdrop.area.width < 1 || backdrop.area.height < 1) return null;
    if (this.painting?.url !== backdrop.url) {
      this.painting?.texture.dispose();
      const texture = new THREE.TextureLoader().load(backdrop.url);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.painting = { url: backdrop.url, texture };
    }
    const texture = this.painting.texture;
    if (!texture.image) return null;
    const area = backdrop.area;
    const u0 = (rect.left - area.left) / area.width;
    const v0 = (rect.top - area.top) / area.height;
    texture.repeat.set(rect.width / area.width, rect.height / area.height);
    // En la textura, v crece hacia arriba.
    texture.offset.set(u0, 1 - v0 - rect.height / area.height);
    return texture;
  }
}

/** Dónde está dibujada la pintura del campamento en la pantalla (en píxeles CSS). */
export interface PortraitBackdrop {
  readonly url: string;
  readonly area: DOMRect;
  readonly school: ElementId;
  /** Cuánto aclara un relámpago ahora mismo (0 a 1). */
  readonly flash: number;
}

/** Una sombra redonda y difusa bajo los pies: un degradado en una textura chica. */
function groundShadow(radius: number): THREE.Mesh {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(
      size / 2,
      size / 2,
      0,
      size / 2,
      size / 2,
      size / 2,
    );
    gradient.addColorStop(0, 'rgba(0,0,0,0.85)');
    gradient.addColorStop(0.4, 'rgba(0,0,0,0.55)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 6, radius * 6),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.01;
  shadow.renderOrder = -1;
  return shadow;
}
