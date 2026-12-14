import {
  type ComboId,
  type ElementId,
  SPELL_WEAVES,
  type SpellId,
  type StatusId,
} from '@crisol/core';

/**
 * Un paso de un combo, tal como se dibuja en el Grimorio:
 * - `spell`: un hechizo justo (sus signos).
 * - `element`: cualquier hechizo de ese elemento (círculo punteado con el signo adentro).
 * - `any`: cualquier hechizo, como el que robaste con Hurto (círculo punteado vacío).
 * `ally` marca el paso que pone el compañero en los combos de equipo.
 */
export type ComboStep =
  | { readonly spell: SpellId; readonly ally?: true }
  | { readonly element: ElementId; readonly ally?: true }
  | { readonly any: true; readonly ally?: true };

export interface Combo {
  readonly id: string;
  readonly name: string;
  /** ★ básico, ★★ intermedio, ★★★ avanzado. */
  readonly level: 1 | 2 | 3;
  /** Aciertos en partidas para que aparezca en el Grimorio con su nombre (y vaya al plan). */
  readonly needed: 2;
  readonly steps: readonly ComboStep[];
  readonly detail: string;
  /** Si es una reacción entre estados: el juego ya la detecta con su evento. */
  readonly reaction?: ComboId;
  /** Lo entrega el tutorial (mientras no exista, viene desbloqueado). */
  readonly tutorial?: true;
  /** Combo de equipo: el acierto cuenta para cada jugador que puso un paso. */
  readonly team?: true;
  /**
   * Todavía no se pudo confirmar con la simulación (ver `ComboDetector.test.ts`): queda en el
   * catálogo, pero el detector no lo cuenta.
   */
  readonly unverified?: true;
  /**
   * Las otras formas de la misma idea: pares de hechizos distintos que hacen lo mismo (ver
   * `comboForms`). `steps` es la forma de ejemplo que se dibuja primero.
   */
  readonly forms?: readonly (readonly ComboStep[])[];
  /** Ids de seguidillas que ahora son una forma de esta: sus aciertos pasan a esta. */
  readonly formerIds?: readonly string[];
}

const s = (spell: SpellId): ComboStep => ({ spell });
const anyOf = (element: ElementId): ComboStep => ({ element });
const ANY: ComboStep = { any: true };

/** Los combos tal como se escriben, antes de sumar las otras formas de cada idea. */
const RAW_COMBOS: readonly Combo[] = [
  // ---------- Reacciones: el primer hechizo es un ejemplo de cómo poner el estado ----------
  {
    id: 'brasa-maldita',
    name: 'Brasa maldita',
    level: 1,
    needed: 2,
    steps: [s('spark'), anyOf('umbra')],
    detail: 'Umbra sobre quien arde: el fuego se vuelve maldición que te devuelve vida.',
    reaction: 'ashenCurse',
    tutorial: true,
  },
  {
    id: 'quiebre',
    name: 'Quiebre',
    level: 1,
    needed: 2,
    steps: [s('iceAge'), anyOf('tormenta')],
    detail: 'Tormenta sobre congelado: rompe el hielo con 50% más.',
    reaction: 'shatter',
    tutorial: true,
  },
  {
    id: 'lena',
    name: 'Leña',
    level: 1,
    needed: 2,
    steps: [s('vine'), anyOf('brasa')],
    detail: 'Brasa sobre enraizado: 25% más y vuelve a quemar.',
    reaction: 'kindling',
  },
  {
    id: 'vapor',
    name: 'Vapor',
    level: 1,
    needed: 2,
    steps: [s('spark'), anyOf('marea')],
    detail: 'Marea sobre quien arde: apaga el fuego y lo deja sin escudos 3 s.',
    reaction: 'steam',
  },
  {
    id: 'lodazal',
    name: 'Lodazal',
    level: 1,
    needed: 2,
    steps: [s('tidalWave'), anyOf('raiz')],
    detail: 'Raíz sobre empapado: enraiza 1 s.',
    reaction: 'mire',
  },
  {
    id: 'conduccion',
    name: 'Conducción',
    level: 2,
    needed: 2,
    steps: [s('tidalWave'), anyOf('tormenta')],
    detail:
      'Tormenta sobre empapado: aturde 0,6 s y pega 20% más. La ola del Maremoto tarda en llegar si el rival está lejos: la Tormenta alcanza a descansar.',
    reaction: 'conduction',
  },

  // ---------- Básico del tutorial ----------
  {
    id: 'amarre',
    name: 'Amarre',
    level: 1,
    needed: 2,
    steps: [s('vine'), s('splash')],
    detail: 'La Liana te lleva al rival y lo enraíza; a quemarropa, el Chorro lo moja y lo aleja.',
    tutorial: true,
  },

  // ---------- Combos de linaje (los enseña el tutorial de cada uno) ----------
  {
    id: 'blanco-quieto',
    name: 'Coraza encima',
    level: 1,
    needed: 2,
    steps: [s('obsidian'), s('step')],
    detail:
      'Con la Obsidiana puesta, el Paso te deja encima del rival: la coraza aguanta sus golpes y, al romperse o terminar, le estalla en la cara.',
  },
  {
    id: 'tormenta-electrica',
    name: 'Poste mojado',
    level: 1,
    needed: 2,
    steps: [s('lightningRod'), s('splash')],
    detail:
      'Deja el Pararrayos y moja al rival con el Chorro: el siguiente rayo cae sobre agua y lo aturde.',
  },
  {
    id: 'liana-y-guardian',
    name: 'Guardián a la espalda',
    level: 2,
    needed: 2,
    steps: [s('mossGuardian'), s('shadowStep')],
    detail:
      'Tu Guardián de musgo te sigue: el Paso sombrío te deja detrás del rival y lo aturde, y el guardián llega a pegarle.',
  },
  {
    id: 'atado-y-a-salvo',
    name: 'A quemarropa',
    level: 1,
    needed: 2,
    steps: [s('shackle'), s('fireball')],
    detail: 'El Garfio lo arrastra hasta ti: a esa distancia lo que lanzas no falla.',
  },
  {
    id: 'hilo-a-ciegas',
    name: 'Hilo tenso',
    level: 1,
    needed: 2,
    steps: [s('drain'), s('step')],
    detail:
      'El Drenaje se corta a 10 m o tras un árbol: cuando el rival huye, el Paso te deja cerca otra vez y el hilo sigue.',
  },

  // ---------- Reacciones encadenadas ----------
  {
    id: 'raiz-y-hoguera',
    name: 'Raíz y hoguera',
    level: 3,
    needed: 2,
    steps: [s('rootPack'), s('fireball'), s('claw')],
    detail: 'Leña sobre el enraizado y luego Brasa maldita sobre la quemadura.',
  },
  {
    id: 'cometa-helado',
    name: 'Cometa helado',
    level: 3,
    needed: 2,
    steps: [s('darkComet'), s('iceAge'), s('chainLightning')],
    detail:
      'El Cometa te deja a su lado y lo silencia; cuando cae el hielo, Tormenta y Brasa ya descansaron.',
  },
  {
    id: 'vapor-y-quiebre',
    name: 'Vapor y quiebre',
    level: 3,
    needed: 2,
    steps: [s('spark'), s('iceAge'), s('tempest')],
    detail: 'Vapor y congelado en el mismo golpe; la primera llegada de la Tempestad lo quiebra.',
  },

  // ---------- Control y golpe ----------
  {
    id: 'sueno-y-lanza',
    name: 'Sueño y cielo',
    level: 2,
    needed: 2,
    steps: [s('nightmare'), s('skySpear')],
    detail:
      'Dormido 3 s no ve el aviso de lo que cae del cielo, y el golpe que lo despierta pega 50% más.',
  },
  {
    id: 'por-los-aires',
    name: 'Por los aires',
    level: 2,
    needed: 2,
    steps: [s('hurricane'), s('fireball')],
    detail: 'Un segundo por los aires: no puede esquivar lo que le lanzas ni dónde cae.',
  },
  {
    id: 'caida-en-raices',
    name: 'Caída en raíces',
    level: 2,
    needed: 2,
    steps: [s('geyser'), s('rootPack')],
    detail: 'Por los aires y, al caer, enraizado 1,5 s.',
  },
  {
    id: 'caer-dormido',
    name: 'Caer dormido',
    level: 3,
    needed: 2,
    steps: [{ spell: 'rootCatapult', ally: true }, s('nightmare'), s('skySpear')],
    detail:
      'Un aliado lo enraíza con la Catapulta; tú lo duermes y, con Tormenta y Brasa sin gastar, la Lanza le cae dormido.',
    team: true,
  },
  {
    id: 'sueno-tras-el-muro',
    // El id queda del combo de antes (con la Muralla de raíces), que ya no sale: la muralla
    // tapa también tus Rayos. Se guarda para no perder lo que cada jugador ya descubrió.
    name: 'Despertar de golpe',
    level: 2,
    needed: 2,
    steps: [s('nightmare'), s('chainLightning')],
    detail: 'Lo duermes y lo despiertas con un golpe directo, que pega 50% más.',
  },
  {
    id: 'punalada-ignea',
    name: 'Puñalada',
    level: 2,
    needed: 2,
    steps: [s('shadowStep'), s('fireball')],
    detail: 'Aturdido 0,6 s no esquiva: lo que lanzas justo después le llega entero.',
  },
  {
    id: 'olla-cerrada',
    name: 'Olla cerrada',
    level: 2,
    needed: 2,
    steps: [s('cauldron'), s('rootPack')],
    detail: 'Enraizado los últimos 1,5 s del hervor: no sale de la olla.',
  },
  {
    id: 'tierra-firme',
    name: 'Tierra firme',
    level: 2,
    needed: 2,
    steps: [s('deluge'), s('meteor')],
    detail: 'Bajo el Diluvio nadie salta ni se teletransporta: sale del meteoro caminando.',
  },
  {
    id: 'reloj-de-arena',
    name: 'Reloj de arena',
    level: 3,
    needed: 2,
    steps: [s('instant'), s('meteor')],
    detail: 'El meteoro cae poco después de que despierta.',
  },

  // ---------- Potenciar y preparar ----------
  {
    id: 'invierno-eterno',
    name: 'Invierno eterno',
    level: 3,
    needed: 2,
    steps: [s('burningEcho'), s('iceAge'), s('chainLightning')],
    detail: 'Congelado más de 2 s seguidos, y el rayo lo quiebra.',
  },
  {
    id: 'emboscada',
    name: 'Emboscada',
    level: 2,
    needed: 2,
    steps: [s('veil'), s('chainLightning')],
    detail: 'Desde el Velo, el primer golpe pega 30% más y el rival no lo ve venir.',
  },
  {
    id: 'corrosion-electrica',
    name: 'Corrosión',
    level: 2,
    needed: 2,
    steps: [s('acid'), s('tempest')],
    detail: 'Con el Ácido recibe 30% más de cada golpe: mientras más golpes, más rinde.',
  },

  // ---------- Zonas, trampas y cuerpo a cuerpo ----------
  {
    id: 'siesta-explosiva',
    name: 'Siesta explosiva',
    level: 3,
    needed: 2,
    steps: [s('pollen'), s('nightmare'), s('spark')],
    detail: 'Dormido junto al Polen: la Chispa lo hace estallar. Pide Afinidad Brasa.',
  },
  {
    id: 'detonador-a-ciegas',
    name: 'Detonador a ciegas',
    level: 3,
    needed: 2,
    steps: [s('solarGrenade'), s('blinding')],
    detail: 'La Ceguera toca la granada y la hace estallar mientras él no ve.',
  },
  {
    id: 'cambio-de-olla',
    name: 'Cambio de olla',
    level: 3,
    needed: 2,
    steps: [s('cauldron'), s('swap')],
    detail: 'Hervidero bajo tus pies e Intercambio: él queda hirviendo.',
  },
  {
    id: 'abrazo-ardiente',
    name: 'Abrazo ardiente',
    level: 2,
    needed: 2,
    steps: [s('immolation'), s('vine')],
    detail: 'Tu aura de fuego encima del rival enraizado.',
  },
  {
    id: 'bomba-viviente',
    name: 'Bomba viviente',
    level: 2,
    needed: 2,
    steps: [s('emberSeed'), s('shadowStep')],
    detail: 'Con la Semilla de fuego encima, apareces a su lado: si te pega, explota con 40.',
  },
  {
    id: 'llegar-acorazado',
    name: 'Llegar acorazado',
    level: 2,
    needed: 2,
    steps: [s('obsidian'), s('vine')],
    detail: 'Entras protegido y lo enraízas dentro del estallido.',
  },

  // ---------- En equipo ----------
  {
    id: 'acido-compartido',
    name: 'Ácido compartido',
    level: 2,
    needed: 2,
    steps: [{ spell: 'acid', ally: true }, ANY],
    detail: 'El Ácido de un aliado y, dentro de 4 s, el golpe más fuerte del otro.',
    team: true,
  },
  {
    id: 'polen-ajeno',
    name: 'Polen ajeno',
    level: 2,
    needed: 2,
    steps: [{ spell: 'pollen', ally: true }, anyOf('brasa')],
    detail: 'El Polen de un aliado estalla con cualquier Brasa, incluso la del rival.',
    team: true,
  },
  {
    id: 'aliado-bomba',
    name: 'Aliado bomba',
    level: 2,
    needed: 2,
    steps: [s('emberSeed')],
    detail: 'Semilla de fuego sobre un aliado que entra al cuerpo a cuerpo.',
    team: true,
  },

  // ---------- Control y golpe (segunda tanda) ----------
  {
    id: 'luz-en-la-pesadilla',
    name: 'Luz en la pesadilla',
    level: 2,
    needed: 2,
    steps: [s('wisp'), s('nightmare')],
    detail: 'La llama lo persigue mientras duerme y explota al llegar.',
  },
  {
    id: 'sueno-guiado',
    name: 'Sueño guiado',
    level: 2,
    needed: 2,
    steps: [s('nightmare'), s('guidedBolt')],
    detail: 'Diriges los 35 del relámpago sobre alguien que no se mueve.',
  },
  {
    id: 'apagon',
    name: 'Apagón',
    level: 3,
    needed: 2,
    steps: [s('shortCircuit'), s('nightmare')],
    detail: 'Si te ataca mientras estás en guardia, queda aturdido 1 s y lo duermes.',
  },
  {
    id: 'abrazo-del-rio',
    name: 'Abrazo del río',
    level: 2,
    needed: 2,
    steps: [s('vine'), s('drown')],
    detail: 'Enraizado a tu lado, no alcanza a salir de lo que canalizas.',
  },
  {
    id: 'enjambre-y-ahogo',
    name: 'Enjambre y ahogo',
    level: 2,
    needed: 2,
    steps: [s('swarm'), s('drown')],
    detail: 'Lento y pegado al enjambre, no escapa del Ahogo.',
  },
  {
    id: 'rio-de-sangre',
    name: 'Río de sangre',
    level: 2,
    needed: 2,
    steps: [s('current'), s('drain')],
    detail: 'Él va lento en el río y tú rápido: el hilo del Drenaje no se corta.',
  },
  {
    id: 'vuelo-de-regreso',
    name: 'Blanco lento',
    level: 2,
    needed: 2,
    steps: [s('speedTheft'), s('ashBird')],
    detail: 'Lento no alcanza a esquivar lo que va lento hacia él.',
  },
  {
    id: 'silencio-entre-espinas',
    name: 'Silencio entre espinas',
    level: 2,
    needed: 2,
    steps: [s('abyss'), s('thornRing')],
    detail: 'Silenciado, no puede saltar fuera del anillo.',
  },
  {
    id: 'grito-y-lanza',
    name: 'Grito y lanza',
    level: 2,
    needed: 2,
    steps: [s('mandrake'), s('skySpear')],
    detail: 'Silenciado no puede responder: lo que cae del cielo le llega sin que pueda cubrirse.',
  },
  {
    id: 'lluvia-a-ciegas',
    name: 'Lluvia a ciegas',
    level: 2,
    needed: 2,
    steps: [s('blinding'), s('meteor')],
    detail: 'Ciego no ve el aviso de lo que cae lejos de él.',
  },
  {
    id: 'pista-falsa',
    name: 'Pista falsa',
    level: 2,
    needed: 2,
    steps: [s('decoy'), s('meteor')],
    detail: 'Mientras persigue a tu doble, el meteoro cae donde va.',
  },
  {
    id: 'ojo-que-todo-lo-ve',
    name: 'Ojo que todo lo ve',
    level: 2,
    needed: 2,
    steps: [s('hunter'), s('meteor')],
    detail: 'Lo encuentras aunque se esconda en la jungla.',
  },

  // ---------- Arrastrar al peligro (Garfio: lo trae 4 m hacia ti) ----------
  {
    id: 'atado-al-volcan',
    name: 'Arrastrado al volcán',
    level: 2,
    needed: 2,
    steps: [s('eruption'), s('shackle')],
    detail: 'Las rocas caen a hasta 5 m del volcán: párate cerca y el Garfio lo trae adentro.',
  },
  {
    id: 'atado-a-la-tormenta',
    name: 'Arrastrado a la tormenta',
    level: 2,
    needed: 2,
    steps: [s('monsoon'), s('shackle')],
    detail: 'La tormenta mide 6 m: desde adentro, el Garfio lo trae al centro.',
  },
  {
    id: 'orbe-y-cadena',
    name: 'Orbe y gancho',
    level: 2,
    needed: 2,
    steps: [s('shackle'), s('erraticOrb')],
    detail: 'El Garfio lo arrastra hasta ti y el orbe le cae encima antes de que se aparte.',
  },
  {
    id: 'quieto-o-quemado',
    name: 'Arrastrado bajo la lluvia',
    level: 2,
    needed: 2,
    steps: [s('fireRain'), s('shackle')],
    detail: 'Bajo la Lluvia de fuego moverse quema: el Garfio lo mueve 4 m aunque no quiera.',
  },

  // ---------- Ollas y trampas de terreno ----------
  {
    id: 'olla-con-cerco',
    name: 'Olla con cerco',
    level: 3,
    needed: 2,
    steps: [s('totemCircle'), s('cauldron')],
    detail: 'Para salir del hervor cruza una línea de tótems y queda aturdido.',
  },
  {
    id: 'olla-contra-el-muro',
    name: 'Olla contra el muro',
    level: 2,
    needed: 2,
    steps: [s('rootWall'), s('cauldron')],
    detail: 'La muralla le cierra la salida más corta del hervor.',
  },
  {
    id: 'tobogan',
    name: 'Tobogán',
    level: 3,
    needed: 2,
    steps: [s('iceTrack'), s('meteor')],
    detail: 'Quien entra se desliza hasta el final sin poder frenar: ahí cae el meteoro.',
  },

  // ---------- Detonar y desde el cielo ----------
  {
    id: 'sol-helado',
    name: 'Sol helado',
    level: 2,
    needed: 2,
    steps: [s('solarGrenade'), s('iceAge')],
    detail: 'La Era de hielo lo congela y hace estallar la granada (40) en el mismo momento.',
  },
  {
    id: 'caer-con-el-meteoro',
    name: 'Sin salida',
    level: 2,
    needed: 2,
    steps: [s('meteor'), s('blizzard')],
    detail:
      'Durante el aviso del Meteoro, la Ventisca lo deja 45% más lento: no alcanza a salir del círculo.',
  },
  {
    id: 'cambio-de-cielo',
    name: 'Cambio de cielo',
    level: 3,
    needed: 2,
    steps: [s('meteor'), s('swap')],
    detail: 'Meteoro sobre ti y cambias de lugar justo antes de que caiga.',
  },
  {
    id: 'muneco-y-meteoro',
    name: 'Muñeco y tempestad',
    level: 3,
    needed: 2,
    steps: [s('voodooDoll'), s('tempest')],
    detail: 'El muñeco no se mueve: cada descarga de la Tempestad le llega entera al marcado.',
  },
  {
    id: 'tras-la-muralla',
    name: 'Tras la muralla',
    level: 2,
    needed: 2,
    steps: [s('rootWall'), s('blackFlame')],
    detail: 'Tu muralla lo frena todo menos la Llama negra, que la atraviesa.',
  },

  // ---------- Robar y devolver ----------
  {
    id: 'hurto-devuelto',
    name: 'Hurto devuelto',
    level: 2,
    needed: 2,
    steps: [s('pickpocket'), ANY],
    detail: 'Le robas un hechizo y se lo lanzas: su gran hechizo, contra él.',
  },
  {
    id: 'tu-propia-arma',
    name: 'Tu propia arma',
    level: 2,
    needed: 2,
    steps: [s('reflection'), ANY],
    detail: 'Copias su hechizo y se lo devuelves.',
  },
  {
    id: 'escudo-y-hoguera',
    name: 'Escudo y plaga',
    level: 3,
    needed: 2,
    steps: [s('humanRod'), s('plague')],
    detail:
      'El Pararrayos humano convierte en escudo los proyectiles que te lanzan; con ese escudo te metes entre ellos y la Plaga salta de uno a otro.',
  },
  {
    id: 'tormenta-de-vuelta',
    name: 'Tormenta de vuelta',
    level: 3,
    needed: 2,
    steps: [s('abyssWail'), s('humanRod')],
    detail: 'Atraes sus proyectiles, quedan flotando y salen hacia él ya tuyos.',
  },

  // ---------- Rematar y sobrevivir ----------
  {
    id: 'ojo-ardiente',
    name: 'Raíz maldita',
    level: 2,
    needed: 2,
    steps: [s('evilEye'), s('vine')],
    detail: 'Con el Mal de ojo encima, lo que lo enraíza dura el doble.',
  },
  {
    id: 'corona-de-fuego',
    name: 'Corona de fuego',
    level: 2,
    needed: 2,
    steps: [s('stormEye'), s('immolation')],
    detail: 'Nada entra a 2 m y tu fuego llega a 2,5: quien se acerca se queda quemándose.',
  },
  {
    id: 'tormenta-en-la-niebla',
    name: 'Tormenta en la niebla',
    level: 2,
    needed: 2,
    steps: [s('crimsonMist'), s('tempest')],
    detail: 'Nadie ve a más de 2 m y cada llegada de la Tempestad te devuelve vida.',
  },

  // ---------- Invocaciones ----------
  {
    id: 'gemelo-abonado',
    name: 'Gemelo abonado',
    level: 2,
    needed: 2,
    steps: [s('shadowTwin'), s('fertilize')],
    detail: 'El doble de vida y de daño para tu clon.',
  },
  {
    id: 'plato-servido',
    name: 'Plato servido',
    level: 3,
    needed: 2,
    steps: [s('carnivore'), s('iceTrack')],
    detail:
      'La Pista de hielo termina en la planta: quien entra se desliza sin frenar hasta su boca.',
  },

  // ---------- Ideas nuevas: estado del rival + lo que lo aprovecha ----------
  {
    id: 'sueno-y-lazo',
    name: 'Sueño y lazo',
    level: 2,
    needed: 2,
    steps: [s('nightmare'), s('vine')],
    detail: 'Despierta atado: el control se encadena y no alcanza a moverse.',
  },
  {
    id: 'sueno-y-respiro',
    name: 'Sueño y respiro',
    level: 1,
    needed: 2,
    steps: [s('nightmare'), s('sap')],
    detail: 'Mientras duerme, te curas o te alejas sin que te persiga.',
  },
  {
    id: 'hielo-y-espinas',
    name: 'Hielo y espinas',
    level: 2,
    needed: 2,
    steps: [s('iceAge'), s('thornRush')],
    detail: 'Congelado no esquiva lo que avanza por el suelo, y la Estampida le pega 50% más.',
  },
  {
    id: 'congelar-y-huir',
    name: 'Congelar y huir',
    level: 1,
    needed: 2,
    steps: [s('iceAge'), s('blink')],
    detail: 'Lo congelas y te vas: cuando sale del hielo ya estás lejos.',
  },
  {
    id: 'tregua',
    name: 'Tregua',
    level: 2,
    needed: 2,
    steps: [s('drown'), s('sap')],
    detail: 'Silenciado no puede tejer: es tu momento para curarte o cubrirte.',
  },
  {
    id: 'perderse',
    name: 'Perderse',
    level: 2,
    needed: 2,
    steps: [s('blinding'), s('blink')],
    detail: 'Ciego solo ve 3 m: te mueves y te pierde.',
  },
  {
    id: 'olla-lenta',
    name: 'Olla lenta',
    level: 2,
    needed: 2,
    steps: [s('speedTheft'), s('cauldron')],
    detail: 'Lento no alcanza a salir de la zona antes de que estalle.',
  },
  {
    id: 'pelea-en-la-niebla',
    name: 'Pelea en la niebla',
    level: 2,
    needed: 2,
    steps: [s('spores'), s('magmaForm')],
    detail: 'Débil, pega 40% menos: te le pegas encima y peleas cuerpo a cuerpo.',
  },
  {
    id: 'golpe-y-escudo',
    name: 'Golpe y escudo',
    level: 1,
    needed: 2,
    steps: [s('chainLightning'), s('iceWall')],
    detail: 'Pegas y te cubres al tiro con lo que dejaste libre.',
  },
  {
    id: 'golpe-y-savia',
    name: 'Golpe y savia',
    level: 1,
    needed: 2,
    steps: [s('chainLightning'), s('sap')],
    detail: 'Pegas y te curas al tiro con lo que dejaste libre.',
  },

  // ---------- Remates sin Brasa contra estados livianos ----------
  {
    id: 'alma-que-arde',
    name: 'Alma que arde',
    level: 2,
    needed: 2,
    steps: [s('fireball'), s('soulTide')],
    detail: 'Lo dejas ardiendo y la Marea de almas te cura el doble al cruzarlo.',
  },
  {
    id: 'barro',
    name: 'Barro',
    level: 2,
    needed: 2,
    steps: [s('splash'), s('rootPack')],
    detail: 'Mojado, la Manada de raíces lo deja enraizado el doble.',
  },
  {
    id: 'tormenta-de-brasas',
    name: 'Tormenta de brasas',
    level: 2,
    needed: 2,
    steps: [s('fireball'), s('tempest')],
    detail: 'Mientras arde, cada descarga de la Tempestad pega 30% más.',
  },

  // ---------- En equipo (segunda tanda) ----------
  {
    id: 'separar-a-los-enlazados',
    name: 'Separar a los enlazados',
    level: 2,
    needed: 2,
    steps: [s('linkBolt'), { any: true, ally: true }],
    detail:
      'Rayo de enlace sobre dos rivales y un aliado aleja a uno (Huracán, Géiser, Corriente…): ambos quedan aturdidos 1 s.',
    team: true,
  },
  {
    id: 'escudo-compartido',
    name: 'Escudo compartido',
    level: 2,
    needed: 2,
    steps: [s('graft'), s('bubble')],
    detail: 'El daño se reparte y la burbuja absorbe la parte de los dos.',
    team: true,
  },
  // ---------- Tercera tanda: aguantar, devolver y escapar ----------
  {
    id: 'coraza-y-mil-pasos',
    name: 'Coraza y mil pasos',
    level: 3,
    needed: 2,
    steps: [s('obsidian'), s('thousandSteps')],
    detail:
      'La Obsidiana aguanta los golpes y, cuando te rodean, saltas intocable golpeando a todos a 8 m.',
  },
  {
    id: 'hielo-y-fuga',
    name: 'Hielo y fuga',
    level: 2,
    needed: 2,
    steps: [s('iceCoffin'), s('blink')],
    detail: 'Te congelas sin recibir daño mientras te pegan y, al salir, te teletransportas lejos.',
  },
  {
    id: 'espejo-y-salto',
    name: 'Espejo y salto',
    level: 2,
    needed: 2,
    steps: [s('waterMirror'), s('blink')],
    detail: 'Devuelves todo lo que te lanzan y después te escapas con el Destello.',
  },
  {
    id: 'olvido-y-fuga',
    name: 'Marea y fuga',
    level: 2,
    needed: 2,
    steps: [s('oblivionMist'), s('blink')],
    detail: 'Las invocaciones del rival se vuelven contra él y tú te vas mientras pelean.',
  },
  {
    id: 'trueno-y-lluvia',
    name: 'Trueno y lluvia',
    level: 2,
    needed: 2,
    steps: [s('thunderclap'), s('healingRain')],
    detail: 'El Estampido no deja que te fijen los que tienes cerca y la lluvia te cura.',
  },
  {
    id: 'cosecha-en-el-anillo',
    name: 'Cosecha en el anillo',
    level: 3,
    needed: 2,
    steps: [s('thornRing'), s('soulTide')],
    detail:
      'Encierras a varios en las zarzas y la Ola de almas los atraviesa: te cura por cada uno.',
  },
  {
    id: 'aguante',
    name: 'Aguante',
    level: 2,
    needed: 2,
    steps: [s('depth'), s('sap')],
    detail: 'Con la Profundidad el daño te llega de a poco, y la Savia te cura mientras tanto.',
  },
  {
    id: 'doble-y-respiro',
    name: 'Doble y respiro',
    level: 2,
    needed: 2,
    steps: [s('decoy'), s('sap')],
    detail: 'Te vuelves invisible, tu doble se los lleva y tú te curas.',
  },
];

/**
 * Las otras formas de cada idea: más hechizos que pueden ir de primero (`first`) o de remate
 * (`second`). Las formas son todos los pares que no repiten elementos; la de `steps` va primero.
 */
const MORE_FORMS: Readonly<
  Record<string, { readonly first?: readonly SpellId[]; readonly second?: readonly SpellId[] }>
> = {
  'sueno-y-lanza': { second: ['meteor'] },
  'sueno-tras-el-muro': { second: ['guidedBolt', 'fireball', 'thornRush'] },
  'sueno-y-lazo': { second: ['rootCatapult'] },
  'sueno-y-respiro': { second: ['blink', 'comet'] },
  'hielo-y-espinas': { second: ['rootPack'] },
  'congelar-y-huir': { second: ['comet', 'step'] },
  amarre: { first: ['rootPack'] },
  'abrazo-del-rio': { first: ['rootPack'] },
  'por-los-aires': { first: ['geyser'], second: ['thornRush', 'ashBird', 'rootPack'] },
  'punalada-ignea': { second: ['thornRush'] },
  'grito-y-lanza': { first: ['abyss'], second: ['meteor'] },
  tregua: { first: ['abyss', 'mandrake'], second: ['bubble', 'spring', 'obsidian'] },
  'lluvia-a-ciegas': { first: ['eclipse'], second: ['skySpear', 'cauldron'] },
  perderse: { first: ['eclipse'], second: ['comet', 'rootCatapult'] },
  'vuelo-de-regreso': { first: ['swarm'], second: ['fireball', 'wisp'] },
  'olla-lenta': { first: ['swarm', 'blizzard'], second: ['meteor', 'eruption'] },
  'corrosion-electrica': { second: ['rootPack'] },
  'pelea-en-la-niebla': { second: ['obsidian'] },
  'ojo-ardiente': { second: ['rootPack'] },
  'atado-y-a-salvo': { second: ['scald'] },
  emboscada: { second: ['skySpear', 'fireball', 'geyser', 'thornRush'] },
  'golpe-y-escudo': {
    first: ['thornRush', 'fireball', 'skySpear'],
    second: ['bubble', 'waterMirror', 'iceCoffin'],
  },
  'golpe-y-savia': { first: ['thornRush', 'fireball', 'skySpear'], second: ['spring'] },
  'alma-que-arde': { first: ['spark'] },
  'tormenta-de-brasas': { first: ['spark'] },
};

/** Seguidillas que pasaron a ser una forma de otra idea: id viejo → id de la idea. */
const ABSORBED: Readonly<Record<string, string>> = {
  'sueno-guiado': 'sueno-tras-el-muro',
  'caida-en-raices': 'por-los-aires',
};

const sharesElement = (a: SpellId, b: SpellId): boolean =>
  SPELL_WEAVES[a].some((e) => SPELL_WEAVES[b].includes(e));

function withForms(combo: Combo): Combo {
  const more = MORE_FORMS[combo.id];
  const formerIds = Object.keys(ABSORBED).filter((id) => ABSORBED[id] === combo.id);
  const [a, b] = combo.steps;
  if (!more || !a || !b || !('spell' in a) || !('spell' in b)) {
    return formerIds.length > 0 ? { ...combo, formerIds } : combo;
  }
  const firsts = [a.spell, ...(more.first ?? [])];
  const seconds = [b.spell, ...(more.second ?? [])];
  const forms = firsts.flatMap((x) =>
    seconds.filter((y) => !sharesElement(x, y)).map((y) => [s(x), s(y)] as const),
  );
  return { ...combo, forms, ...(formerIds.length > 0 ? { formerIds } : {}) };
}

/**
 * El catálogo cerrado de combos: 6 reacciones y las seguidillas, cada una una idea con una o
 * varias formas. Solo documenta sinergias que ya existen en el juego; acertarlos no da nada
 * extra, el premio es descubrirlos.
 */
export const COMBOS: readonly Combo[] = RAW_COMBOS.filter((c) => !(c.id in ABSORBED)).map(
  withForms,
);

/** Las formas de un combo: sus pasos, o todos los pares de la idea. */
export function comboForms(combo: Combo): readonly (readonly ComboStep[])[] {
  return combo.forms ?? [combo.steps];
}

/**
 * Cómo se reconoce en partida que un combo de hechizos salió (las reacciones ya tienen su
 * evento). Los pasos se leen de los hechizos que lanzas ('release'), en orden y sin otro hechizo
 * tuyo entre medio; el combo cuenta cuando ocurre el remate:
 * - `hit` (por defecto): golpeas a un mago rival después del último paso. Con `status`, solo si
 *   el rival tenía ese estado justo antes del golpe (dormido, en el aire, enraizado…).
 * - `reaction`: sale esa reacción, tuya, después del último paso.
 * - `cast`: basta con lanzar el último paso (cuando el remate no es un golpe: invocar, cambiar
 *   de lugar, volver atrás).
 * - `status`: un rival recibe el estado `status` después del último paso (cuando el remate es
 *   un estado sin daño, como dormirlo).
 */
export interface ComboDetect {
  readonly finish?: 'hit' | 'reaction' | 'cast' | 'status';
  readonly status?: StatusId;
  readonly reaction?: ComboId;
  /** El remate es un hilo que quita de a poco (Drenaje): cuenta cualquier golpe, por chico. */
  readonly trickle?: true;
  /** Lo que además tiene que cumplirse para que el combo cuente (ver `ComboCheck`). */
  readonly check?: ComboCheck;
  /** Plazo propio para el remate, en segundos, si tarda más que `finishWindow`. */
  readonly window?: number;
}

/**
 * Condiciones propias de algunos combos, que el detector revisa en la partida:
 * - `sleepWhileStunned`: el rival se duerme estando aturdido (la Pesadilla no hace daño).
 * - `sharedShield`: te pegan y la burbuja de tu aliado injertado absorbe su parte.
 * - `seedOnAlly`: la Semilla de fuego que explota la llevaba un aliado, no tú.
 * - `ringActive`: tu Anillo de zarzas sigue en pie y encierra a un rival.
 * - `twoAttackers`: dos rivales distintos te atacaron (aunque no te hicieran daño) desde poco antes
 *   del primer paso hasta el último.
 * - `selfShield`: tenías escudo cuando tu remate los alcanzó.
 * - `hitBefore`: le pegaste a un rival desde el primer paso (pegar y después cubrirte).
 * En un remate `cast` con `status`, algún rival tiene que tener ese estado al lanzarlo.
 */
export type ComboCheck =
  | 'hitBefore'
  | 'sleepWhileStunned'
  | 'sharedShield'
  | 'seedOnAlly'
  | 'ringActive'
  | 'twoAttackers'
  | 'selfShield';

/** Plazos del detector, en segundos. */
export const COMBO_TIMING = {
  /** Lo más que puede pasar entre un paso y el siguiente (cubre el descanso de un elemento). */
  maxGap: 8,
  /** Lo más que puede tardar el remate después del último paso (vuelo, aviso, cuenta). */
  finishWindow: 4.5,
  /**
   * Daño mínimo para que un golpe cuente como remate: así no rematan los tics de una quemadura
   * o de una zona que dejó un paso anterior.
   */
  minHit: 1,
} as const;

/** Lo que no se dice aquí es un `hit` sin estado. */
export const COMBO_DETECT: Readonly<Record<string, ComboDetect>> = {
  amarre: { status: 'root' },
  'raiz-y-hoguera': { finish: 'reaction', reaction: 'ashenCurse' },
  'cometa-helado': { finish: 'reaction', reaction: 'shatter' },
  'vapor-y-quiebre': { finish: 'reaction', reaction: 'shatter' },
  'invierno-eterno': { finish: 'reaction', reaction: 'shatter' },
  'sueno-y-lanza': { status: 'asleep' },
  'por-los-aires': { status: 'airborne' },
  'caer-dormido': { status: 'asleep' },
  'sueno-tras-el-muro': { status: 'asleep' },
  'luz-en-la-pesadilla': { status: 'asleep' },
  'rio-de-sangre': { trickle: true },
  'vuelo-de-regreso': { status: 'slow' },
  // Las zarzas queman al cruzarlas: el remate es una quemadura.
  'silencio-entre-espinas': { status: 'silenced', trickle: true },
  'grito-y-lanza': { status: 'silenced' },
  'lluvia-a-ciegas': { status: 'blind' },
  'sueno-y-lazo': { finish: 'status', status: 'root' },
  'sueno-y-respiro': { finish: 'cast', status: 'asleep' },
  'hielo-y-espinas': { status: 'frozen' },
  'congelar-y-huir': { finish: 'cast', status: 'frozen' },
  tregua: { finish: 'cast', status: 'silenced' },
  perderse: { finish: 'cast', status: 'blind' },
  'olla-lenta': { status: 'slow', window: 6 },
  'pelea-en-la-niebla': { finish: 'cast', status: 'weak' },
  'punalada-ignea': { status: 'stunned' },
  'alma-que-arde': { status: 'burn' },
  barro: { status: 'soaked' },
  'tormenta-de-brasas': { status: 'burn' },
  'golpe-y-escudo': { finish: 'cast', check: 'hitBefore' },
  'golpe-y-savia': { finish: 'cast', check: 'hitBefore' },
  'hilo-a-ciegas': { trickle: true },
  'gemelo-abonado': { finish: 'cast' },
  'separar-a-los-enlazados': { finish: 'cast' },
  // Remata cuando te pegan y la burbuja de tu aliado absorbe su parte.
  'escudo-compartido': { finish: 'hit', check: 'sharedShield' },
  apagon: { finish: 'status', status: 'asleep', check: 'sleepWhileStunned' },
  'orbe-y-cadena': { trickle: true },
  'aliado-bomba': { check: 'seedOnAlly' },
  // El Pararrayos da el rayo que reacciona con el agua del Chorro.
  'tormenta-electrica': { finish: 'reaction', reaction: 'conduction' },
  'ojo-ardiente': { finish: 'status', status: 'root' },
  // Deslizarse 12 m, quedar 1,5 s en la planta y salir escupido.
  'plato-servido': { window: 7 },
  'escudo-y-hoguera': { check: 'selfShield', trickle: true },
  // Aguantar, devolver y escapar: cuentan si dos rivales distintos te estaban atacando, o si
  // tienes a uno encerrado en las zarzas.
  'coraza-y-mil-pasos': { check: 'twoAttackers' },
  'hielo-y-fuga': { finish: 'cast', check: 'twoAttackers' },
  'espejo-y-salto': { finish: 'cast', check: 'twoAttackers' },
  'olvido-y-fuga': { finish: 'cast', check: 'twoAttackers' },
  'trueno-y-lluvia': { finish: 'cast', check: 'twoAttackers' },
  'cosecha-en-el-anillo': { finish: 'cast', check: 'ringActive' },
  aguante: { finish: 'cast', check: 'twoAttackers' },
  'doble-y-respiro': { finish: 'cast', check: 'twoAttackers' },
  // El Llanto suelta los proyectiles recién al terminar (5 s).
  'tormenta-de-vuelta': { window: 7 },
};

/**
 * Los que el detector todavía no puede distinguir de otra jugada parecida. Quedan en el
 * catálogo, pero no cuentan.
 */
export const COMBO_UNDETECTABLE: ReadonlySet<string> = new Set();
