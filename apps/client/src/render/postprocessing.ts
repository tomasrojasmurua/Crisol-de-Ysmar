import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

/**
 * Resplandor de la magia: solo lo muy brillante (orbes, conjuros, braseros) se derrama en luz.
 * La escena en sí queda apagada, como pide la dirección de arte.
 */
export class PostProcessing {
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  /** Con gráficos livianos se dibuja directo, sin resplandor ni corrección de color. */
  enabled = true;
  /** El ánimo de la fase (ver `arena/mood.ts`): tinte de las sombras y calor de los medios tonos. */
  readonly shadowTint = { value: new THREE.Vector3(0.9, 0.88, 1.1) };
  readonly heat = { value: 0 };

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly scene: THREE.Scene,
    private readonly camera: THREE.Camera,
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.6, 0.5, 0.88);
    sanitizeBloomInput(this.bloom);
    const bloom = new MergedBloom(this.bloom);
    this.composer.addPass(bloom);
    // El toque de color va dentro de la pasada final (tono y sRGB) y no en una pasada aparte:
    // cada pasada de pantalla completa lee y escribe todos los píxeles, y en un Android de gama
    // media esa sola pasada era cerca de un 12% del cuadro con calidad Alta.
    const output = new OutputPass();
    output.material.uniforms.uShadowTint = this.shadowTint;
    output.material.uniforms.uHeat = this.heat;
    output.material.uniforms.tBloom = { value: bloom.texture };
    output.material.fragmentShader = withGrade(withBloom(output.material.fragmentShader));
    // La pasada final dibuja en la pantalla: no hace falta turnar las texturas intermedias.
    // Turnándolas, cada cuadro la escena caía en una distinta y las dos vivían en la tarjeta
    // gráfica con su suavizado de bordes (unos 40 MB cada una en un iPhone). Con una sola, la
    // otra nunca se crea. Esa memoria de más puede bastar para que Safari le quite el dibujo a la
    // página en plena partida (todo negro con la interfaz viva; ver `watchContext`).
    output.needsSwap = false;
    this.composer.addPass(output);
  }

  setSize(width: number, height: number, pixelRatio: number): void {
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(width, height);
    // El resplandor se calcula a media resolución: casi no se nota y cuesta mucho menos.
    this.bloom.resolution.set(width / 2, height / 2);
  }

  /**
   * Suavizado de bordes (MSAA) de la textura donde se dibuja la escena, solo con calidad Alta:
   * 0 lo apaga. Cambiarlo rehace las texturas intermedias, no los sombreadores.
   */
  setSamples(samples: number): void {
    // Las dos: la que no se usa no ocupa memoria, pero queda lista igual si algo la pide.
    for (const target of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (target.samples === samples) continue;
      target.samples = samples;
      target.dispose();
    }
  }

  /**
   * Dónde se dibuja la escena: en Alta, en la textura intermedia del resplandor (color lineal y
   * sin tono, que se aplica al final); en Liviana, directo en la pantalla. Los sombreadores
   * dependen de eso, así que se compilan de antemano apuntando aquí (ver `ShaderWarmup`). Es la
   * de lectura del compositor: sin turnos, la misma en cada cuadro.
   */
  get sceneTarget(): THREE.WebGLRenderTarget | null {
    return this.enabled ? this.composer.readBuffer : null;
  }

  render(): void {
    if (this.enabled) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }
}

/**
 * Toque final de color, en la misma pasada que el tono y el sRGB: bordes oscuros (viñeta) que
 * centran la mirada y además ayudan a leer el HUD de las esquinas, sombras teñidas de violeta
 * frío y un poco más de contraste. Las zonas iluminadas (magia, velas) quedan intactas. Se aplica
 * sobre el color ya en sRGB, igual que cuando era una pasada aparte.
 */
const GRADE = /* glsl */ `
  {
    vec4 color = clamp(gl_FragColor, 0.0, 1.0);
    float lum = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    float shadow = 1.0 - smoothstep(0.0, 0.45, lum);
    color.rgb = mix(color.rgb, color.rgb * uShadowTint, shadow);
    // Muerte súbita: los medios tonos se calientan, la magia brillante queda igual.
    float mid = smoothstep(0.05, 0.3, lum) * (1.0 - smoothstep(0.55, 0.9, lum));
    color.rgb = mix(color.rgb, color.rgb * vec3(1.18, 0.9, 0.82), uHeat * mid);
    // Luces cálidas y un poco más de color, como la maqueta: lo iluminado tira a dorado.
    float light = smoothstep(0.25, 0.75, lum);
    color.rgb *= mix(vec3(1.0), vec3(1.08, 1.02, 0.9), light);
    float grey = dot(color.rgb, vec3(0.299, 0.587, 0.114));
    color.rgb = mix(vec3(grey), color.rgb, 1.15);
    color.rgb = clamp((color.rgb - 0.5) * 1.08 + 0.5, 0.0, 1.0);
    vec2 d = (vUv - 0.5) * vec2(1.0, 1.25);
    float vignette = smoothstep(0.8, 0.3, length(d));
    color.rgb *= mix(0.62, 1.0, vignette);
    gl_FragColor = color;
  }
`;

/** Agrega el toque de color al final del sombreador de la pasada de salida de three.js. */
function withGrade(fragmentShader: string): string {
  const end = fragmentShader.lastIndexOf('}');
  const main = fragmentShader.indexOf('void main');
  if (end < 0 || main < 0) return fragmentShader;
  const uniforms = 'uniform vec3 uShadowTint;\nuniform float uHeat;\n';
  return `${fragmentShader.slice(0, main)}${uniforms}${fragmentShader.slice(main, end)}${GRADE}}`;
}

/** Lo que lee la pasada final, tal como la arma three.js. */
const OUTPUT_READ = 'gl_FragColor = texture2D( tDiffuse, vUv );';

/**
 * La pasada final suma el resplandor ella misma, antes del tono: la misma cuenta que hacía el
 * resplandor al pegarse sobre la escena (suma pura), así que la imagen no cambia.
 */
function withBloom(fragmentShader: string): string {
  if (!fragmentShader.includes(OUTPUT_READ)) return fragmentShader;
  return fragmentShader
    .replace(
      'uniform sampler2D tDiffuse;',
      'uniform sampler2D tDiffuse;\nuniform sampler2D tBloom;',
    )
    .replace(OUTPUT_READ, 'gl_FragColor = texture2D( tDiffuse, vUv ) + texture2D( tBloom, vUv );');
}

/**
 * El resplandor de three.js (`UnrealBloomPass`) sin su último paso. Ese paso volvía a pegar el
 * resplandor sobre la escena entera: una pasada más de pantalla completa que escribía en la
 * textura de la escena, la que lleva suavizado de bordes, y obligaba a resolverlo otra vez. Ahora
 * el resplandor queda en su textura (a media resolución) y lo suma la pasada final (`withBloom`),
 * que igual lee cada píxel: el mismo resultado con una escritura de pantalla completa menos por
 * cuadro. Los pasos de antes (brillos, desenfoques y mezcla) son los de three.js, tal cual.
 */
class MergedBloom extends Pass {
  private readonly quad = new FullScreenQuad();
  private readonly oldClear = new THREE.Color();

  constructor(private readonly bloom: UnrealBloomPass) {
    super();
    // La escena sigue en la misma textura: la pasada final la lee de ahí.
    this.needsSwap = false;
  }

  /** Donde queda el resplandor terminado (la pasada final lo suma). */
  get texture(): THREE.Texture {
    const target = this.bloom.renderTargetsHorizontal[0];
    if (!target) throw new Error('El resplandor no tiene textura');
    return target.texture;
  }

  override setSize(width: number, height: number): void {
    this.bloom.setSize(width, height);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _writeBuffer: THREE.WebGLRenderTarget,
    readBuffer: THREE.WebGLRenderTarget,
  ): void {
    const bloom = this.bloom;
    const quad = this.quad;
    renderer.getClearColor(this.oldClear);
    const oldAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(bloom.clearColor, 0);

    // 1. Lo muy brillante.
    const high = bloom.highPassUniforms as Record<string, THREE.IUniform>;
    setUniform(high, 'tDiffuse', readBuffer.texture);
    setUniform(high, 'luminosityThreshold', bloom.threshold);
    quad.material = bloom.materialHighPassFilter;
    renderer.setRenderTarget(bloom.renderTargetBright);
    renderer.clear();
    quad.render(renderer);

    // 2. Desenfocado en cada tamaño, de mayor a menor.
    let input = bloom.renderTargetBright;
    for (let i = 0; i < bloom.nMips; i++) {
      const material = bloom.separableBlurMaterials[i];
      const horizontal = bloom.renderTargetsHorizontal[i];
      const vertical = bloom.renderTargetsVertical[i];
      if (!material || !horizontal || !vertical) break;
      quad.material = material;
      setUniform(material.uniforms, 'colorTexture', input.texture);
      setUniform(material.uniforms, 'direction', BLUR_X);
      renderer.setRenderTarget(horizontal);
      renderer.clear();
      quad.render(renderer);
      setUniform(material.uniforms, 'colorTexture', horizontal.texture);
      setUniform(material.uniforms, 'direction', BLUR_Y);
      renderer.setRenderTarget(vertical);
      renderer.clear();
      quad.render(renderer);
      input = vertical;
    }

    // 3. Los tamaños mezclados, en la textura que lee la pasada final.
    const composite = bloom.compositeMaterial;
    quad.material = composite;
    setUniform(composite.uniforms, 'bloomStrength', bloom.strength);
    setUniform(composite.uniforms, 'bloomRadius', bloom.radius);
    setUniform(composite.uniforms, 'bloomTintColors', bloom.bloomTintColors);
    renderer.setRenderTarget(bloom.renderTargetsHorizontal[0] ?? null);
    renderer.clear();
    quad.render(renderer);

    renderer.setClearColor(this.oldClear, oldAlpha);
    renderer.autoClear = oldAutoClear;
  }
}

/** Las dos direcciones del desenfoque (las mismas de three.js). */
const BLUR_X = new THREE.Vector2(1, 0);
const BLUR_Y = new THREE.Vector2(0, 1);

function setUniform(uniforms: Record<string, THREE.IUniform>, name: string, value: unknown): void {
  const uniform = uniforms[name];
  if (uniform) uniform.value = value;
}

/** Lo que lee el resplandor, tal como lo arma three.js. */
const HIGH_PASS_READ = 'vec4 texel = texture2D( tDiffuse, vUv );';

/**
 * El resplandor lee solo valores sanos: entre 0 y 64, sin NaN ni infinitos. Un solo píxel NaN de
 * la escena (un sombreador que se pasa de la raya en un iPhone) se desparrama por las pasadas de
 * desenfoque del resplandor hasta cubrir toda la pantalla, y la escena queda negra con la
 * interfaz viva. Un NaN se cambia por 0 (`isnan`); si la tarjeta gráfica se salta esa revisión,
 * `min` y `max` igual lo dejan dentro de 0 a 64 (un brillo, nunca negro). Lo comprueba
 * `prueba/pantalla.mjs`, con una mancha que da NaN a propósito.
 */
function sanitizeBloomInput(bloom: UnrealBloomPass): void {
  const material = (bloom as unknown as { materialHighPassFilter?: THREE.ShaderMaterial })
    .materialHighPassFilter;
  if (!material?.fragmentShader.includes(HIGH_PASS_READ)) return;
  material.fragmentShader = material.fragmentShader.replace(
    HIGH_PASS_READ,
    'vec4 texel = texture2D( tDiffuse, vUv );\n' +
      'texel = any( isnan( texel ) ) ? vec4( 0.0 ) : max( min( texel, vec4( 64.0 ) ), vec4( 0.0 ) );',
  );
  material.needsUpdate = true;
}
