import { createMatch, type GameRules, type Wizard } from '@crisol/core';
import * as THREE from 'three';
import { PORTRAIT_RIM_STRENGTH, type WizardLook, WizardView } from './WizardView';

/**
 * Tu mago en la tarjeta del menú: una escena aparte, con su propia luz de estudio, que se
 * dibuja encima de la arena solo en el recuadro de la tarjeta. Así se ve exactamente como
 * lo vestiste, sin un retrato pintado aparte.
 */
export class MenuPortrait {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 0.7, 0.1, 30);
  private view: WizardView | null = null;
  private wizard: Wizard | null = null;
  private lookKey = '';
  private readonly backdrop = new THREE.Color('#0d0b14');
  /** La pintura del campamento, para dibujarla detrás del mago (ver `PortraitBackdrop`). */
  private painting: { url: string; texture: THREE.Texture } | null = null;

  constructor(private readonly rules: GameRules) {
    this.scene.add(new THREE.HemisphereLight('#a9b2e0', '#2a2018', 2.4));
    const key = new THREE.DirectionalLight('#ffe2bd', 3.6);
    key.position.set(-2, 3, 3);
    const rim = new THREE.DirectionalLight('#9fb6ff', 2.2);
    rim.position.set(2, 2.5, -3);
    this.scene.add(key, rim);
    this.camera.position.set(0, 1.25, 5.4);
    this.camera.lookAt(0, 1.0, 0);
  }

  setLook(look: WizardLook): void {
    const key = JSON.stringify(look);
    if (key === this.lookKey) return;
    this.lookKey = key;
    this.view?.dispose();
    const state = createMatch(
      { seed: 1, deathRule: 'out', wizards: [{ team: 0, spawn: { x: 0, z: 0 } }] },
      this.rules,
    );
    this.wizard = state.wizards[0] ?? null;
    this.view = new WizardView(look, this.rules, null, PORTRAIT_RIM_STRENGTH);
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
    // Gira despacio para lucir la ropa por todos lados.
    view.group.rotation.y = Math.sin(timeSeconds * 0.35) * 0.9;
    this.camera.aspect = rect.width / rect.height;
    this.camera.updateProjectionMatrix();

    const height = renderer.domElement.clientHeight;
    const y = height - rect.bottom;
    const previousClear = renderer.getClearColor(new THREE.Color());
    const previousAlpha = renderer.getClearAlpha();
    renderer.setScissorTest(true);
    renderer.setScissor(rect.left, y, rect.width, rect.height);
    renderer.setViewport(rect.left, y, rect.width, rect.height);
    renderer.setClearColor(this.backdrop, 1);
    renderer.clear();
    this.scene.background = this.paintingFor(backdrop, rect);
    renderer.render(this.scene, this.camera);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, renderer.domElement.clientWidth, height);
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
}
