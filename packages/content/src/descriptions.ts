import type { SpellId } from '@crisol/core';

/**
 * Qué hace cada hechizo, en una frase, para el Grimorio y el modo entrenamiento. Sale del
 * documento de diseño (y de `docs/traspaso/tanda-4.md` para la cuarta tanda). Los números exactos
 * los muestra el juego leyendo las reglas, así que si se ajusta el balance, cambia esta frase solo
 * si cambia lo que el hechizo hace.
 */
export const SPELL_DESCRIPTIONS: Readonly<Record<SpellId, string>> = {
  spark: 'Dardo rápido: 10 de daño y quema 3 s.',
  step: 'Te desplazas 4 m hacia donde apuntas.',
  splash:
    'Chorro de agua de 4 m por 0,9 s que puedes girar: empuja, moja y apaga lo de Brasa que toca. Pega poco y mientras sale vas lento.',
  sap: 'Te curas 15 en 3 s.',
  claw: 'Golpe instantáneo a 6 m: 6 de daño y robas 6.',
  fireball: 'Proyectil lento y grande que explota en 3 m: 30 de daño y quema.',
  comet: 'Te lanzas 10 m y dejas un rastro de fuego por 3 s que quema a quien lo pise.',
  blink: 'Te teletransportas 7 m al instante, incluso a través de árboles y rocas.',
  chainLightning: 'Rayo instantáneo a 9 m que salta a dos blancos más cercanos: 27, 16 y 10.',
  geyser:
    'Marcas un punto a 8 m; tras 0,6 s de aviso brota un géiser hirviente de 2 m que levanta por los aires 1 s a quien esté encima (18).',
  iceCoffin:
    'Te congelas 1,5 s: no recibes daño ni estados, pero no actúas. Al salir quedas limpio.',
  thornRush:
    'Cinco brotes de espinas avanzan en línea 10 m, uno cada 0,1 s; cada uno golpea 2 m alrededor (13 cada uno).',
  rootWall:
    'Golpeas el suelo y brota una muralla de 8 m por 5 s, de lado a donde miras. Bloquea paso, proyectiles y vista de todos. El rival sobre el que brota sale por los aires 0,5 s.',
  veil: 'Invisible 4 s: te ven solo a 2 m o si te pegan. El primer hechizo que lances desde el velo hace 30% más.',
  drain:
    'Atas un hilo a un rival a 7 m: le quitas 8,5 por segundo hasta 3 s y recuperas tres cuartos de eso. Se corta si se aleja a más de 10 m o pasa tras un árbol.',
  obsidian:
    'Coraza que absorbe 40 por 4 s; al romperse o terminar, estalla en 2,5 m con 15 de daño.',
  wisp: 'Invoca una llama que persigue al rival más cercano por 6 s y explota al tocarlo (16). Se esquiva o se apaga de un golpe.',
  ignite:
    'Revientas en llamas a tu alrededor: 20 de daño y quemadura en 3 m, y aturdes 0,4 s, lo justo para cortar lo que estén canalizando.',
  blizzard:
    'Torbellino fijo de 3,5 m por 4 s: rivales dentro 45% más lentos y los proyectiles que lo cruzan se desvían.',
  lightningRod:
    'Poste por 8 s que da un rayo de 6 al rival más cercano a 7 m cada segundo. Tiene 25 de vida.',
  shadowStep:
    'Apareces detrás de un rival a 6 m, lo golpeas con 10 y lo aturdes 0,6 s: corta lo que esté tejiendo o canalizando.',
  current:
    'Río de 10 m por 4 s: tú y tus aliados a favor corren 50% más rápido; los rivales que lo cruzan quedan empapados: muy lentos, y Tormenta o Raíz encima reaccionan.',
  iceWall:
    'Muro de 5 m que frena a los rivales, sus proyectiles y su vista por 4 s. Sin arrastrar, sale pegado a ti.',
  spring:
    'Fuente de 3 m por 5 s que cura 6 por segundo a ti y a tus aliados, y les quita ceguera, lentitud, quemaduras y otros estados que no desarman.',
  vine: 'Lanzas una liana a 9 m. Si toca un árbol o una roca, vuelas hacia ahí; si toca a un rival, vas hacia él y lo enraízas 1 s.',
  mossGuardian:
    'Invocas por 10 s una criatura de 30 de vida que te sigue, pega de cerca y se pone delante de los proyectiles.',
  spores: 'Nube de 3 m por 4 s: los rivales dentro quedan Débiles, hacen 40% menos daño por 3 s.',
  decoy:
    'Quedas invisible 1,5 s y un doble tuyo corre hacia donde apuntas. Si un rival le pega al doble, estalla y lo deja ciego 2 s.',
  blinding:
    'Proyectil de sombra: 9 de daño, y el rival tocado solo ve 3 m a su alrededor por 4 s y se le apaga el minimapa.',
  shackle:
    'Gancho de sombra a 10 m: si acierta, 8 de daño y arrastra al rival 4 m hacia ti. No corta lo que esté canalizando.',
  meteor: 'Tras 1,5 s de aviso cae en 5 m: 60 de daño.',
  fireRain: 'Por 5 s cae fuego sobre cada rival que se mueva a 10 m; quedarse quieto lo salva.',
  blackFlame: 'Proyectil que atraviesa muros, escudos e invocaciones.',
  emberStride:
    'Te teletransportas a un fuego tuyo a 15 m (suelo ardiendo, Hoguera o Chispas). Si no hay, saltas 6 m y dejas fuego en los dos lados.',
  darkComet: 'Proyectil que, si acierta, te lleva junto al rival y lo silencia 1 s.',
  skySpear: 'Tras 0,5 s cae un rayo en línea de 14 m: 45 de daño.',
  tempest: 'Tres destellos de 6 m en 2 s; cada llegada descarga 18 en 2 m.',
  hurricane: 'Un tornado avanza lento y levanta por los aires 1 s a quien toca.',
  swap: 'Cambias de lugar con cualquier mago, aliado o rival, que veas a 12 m.',
  erraticOrb: 'Un orbe lento avanza 12 m y da rayos a todo rival a 4 m mientras pasa.',
  iceAge: 'Tras 0,8 s de aviso, todo rival a 6 m queda congelado 1,2 s.',
  cauldron: 'El suelo en 6 m empieza a hervir; quien siga encima a los 3 s recibe 50.',
  steamJet: 'Te impulsas 7 m hacia atrás y el chorro quema hacia adelante.',
  drown:
    'Canalizas 2 s sobre un rival a 6 m; si no sale del alcance, queda silenciado 2 s y recibe 26.',
  mangrove: 'Un muro de manglar de 6 m que frena proyectiles pero deja pasar a los magos.',
  tidalWave: 'Una ola gigante cruza el campo y deja 70% más lento a quien toca.',
  rootCatapult:
    'Una raíz te lanza en arco 12 m por encima de todo; al caer enraízas a quien esté a 3 m.',
  sowing: 'Siembra seis trampas en un área al instante.',
  thornRing:
    'Un anillo de espinas ardientes de 6 m encierra a quien quede adentro por 5 s; cruzarlo quema.',
  treeStride:
    'Entras en un árbol o una creación de Raíz tuya (Muralla, Guardián, Hongo, Brote) y sales por otra a hasta 20 m. Si no hay, avanzas 8 m bajo tierra.',
  soulPyre: 'Marca hasta 3 rivales; a los 2 s cada uno recibe 25 más 10% de la vida que le falta.',
  portal:
    'Dos portales por 8 s, uno a tus pies y otro a 12 m: cualquiera que entra sale por el otro.',
  phantom: 'Por 4 s atraviesas magos, muros y árboles caminando.',
  abyss: 'Tras un aviso, un vórtice de 4 m silencia 1,5 s a todos los rivales adentro.',
  nightmare: 'El rival se duerme 3 s; despierta si recibe daño, y ese golpe pega 50% más.',
  ashBird: 'Un ave de fuego vuela 12 m y vuelve, quemando todo lo que cruza.',
  wanderingSparks:
    'Tres chispas giran a tu alrededor 8 s y salen disparadas al primer rival que se acerque a 4 m.',
  magmaGolem: 'Un gólem por 12 s que se pone delante tuyo y explota al caer.',
  glacier: 'Un elemental de hielo por 10 s que congela 1 s al primer rival que toca.',
  swarm: 'Un enjambre persigue al rival por 5 s, lo ralentiza y le tapa parte de la vista.',
  rootPack: 'Cuatro bestias de raíz cargan en línea y enraízan a quien atropellan.',
  ancientTree:
    'Un árbol gigante por 15 s que bloquea proyectiles y golpea en área cada 2 s, enraizando.',
  shadowTwin: 'Un clon tuyo de 30 de vida pelea solo por 8 s con golpes básicos.',
  carnivore:
    'Una planta por 10 s traga al primer rival que se acerca, lo deja 1,5 s fuera de juego y lo escupe con daño.',
  hotSpring: 'Zona de 4 m por 6 s: tú y tus aliados tejen 40% más rápido.',
  tailwind: 'Tú y tus aliados a 8 m corren 50% más rápido por 5 s.',
  bubble: 'Encierras a un aliado, o a ti, en una burbuja que absorbe 60 por 4 s.',
  lifeWater:
    'Revives al instante a un aliado caído a 8 m, con 30% de vida. Si no hay, curas 30 al aliado apuntado o a ti.',
  healingRain: 'Lluvia de 8 m por 6 s: cada segundo cura y limpia estados de tus aliados.',
  sacrifice:
    'Le pasas 40 de tu vida a un aliado a 10 m. Sin aliado, pagas 25 de vida y descansas todos tus elementos.',
  garden: 'Cinco flores en el suelo; un aliado que pisa una se cura 20.',
  lifeLink:
    'Por 6 s, cada golpe que das cura lo mismo a tu aliado más cercano; sin aliado, te cura a ti la mitad.',
  immolation: 'Por 5 s ardes: quemas a todo a 2,5 m y te curas con ese daño.',
  stormEye: 'Por 4 s nada entra a 2 m de ti: proyectiles y magos se detienen en el borde.',
  purify: 'Te limpias de todo estado y quedas inmune a estados por 3 s, pudiendo actuar.',
  soulTide: 'Una ola recorre 12 m: pega 12 a cada rival que atraviesa y te cura 12 por cada uno.',
  combustion: 'Por 5 s, cada hechizo que el rival teja le hace 10 de daño a él mismo.',
  speedTheft: 'Por 5 s el rival va 45% más lento y tú 50% más rápido.',
  acid: 'El rival tocado recibe 30% más daño de todo por 4 s.',
  mist: 'Nube de 6 m por 5 s: los rivales adentro tejen 50% más lento y a tu equipo se le apagan las quemaduras.',
  eclipse: 'Por 5 s los rivales solo ven 3 m en todo el campo; tu equipo ve normal.',
  plague: '10 de daño por segundo por 4 s, y salta a cualquier rival que se acerque a 2 m.',
  forestFire:
    'Muro de fuego de 8 m, cruzado a 6 m, por 4 s: quema a quien lo cruza y a los árboles que toca. Marea lo apaga.',
  tameBeast:
    'La invocación rival chica o mediana que apuntes a 10 m pelea para ti 8 s y se deshace. Sin una, doma la bestia de la jungla.',
  treeSprout: 'Haces crecer un árbol a 10 m que queda toda la ronda. Máximo 2 por mago.',
  barometer:
    'Por 5 s, el primer rival que te pegue de cerca o con un hechizo queda aturdido 0,8 s. Las zonas no la gastan.',
  hunter:
    'Por 6 s ves a todos los rivales del mapa y corres 30% más rápido. Les arranca el Velo a los rivales.',
  track: 'Marca 6 s: si el rival salta o se teletransporta, queda enraizado 1 s al llegar.',
  sentinel:
    'Un ojo de sombra por 60 s en un punto: ves todo a 8 m a su alrededor y les quita el Velo a los rivales que pasan.',
  crimsonMist: 'Niebla de 7 m por 5 s: nadie ve a más de 2 m y tú robas vida con cada golpe.',
  erasingRain:
    'Te quita todas las marcas (Hambre, Venganza, Juramento, Rayo de enlace, Pira, rastros) y por 4 s no te pueden marcar ni verte en el minimapa.',
  mirage:
    'Tres copias tuyas aparecen y se mueven como tú por 4 s; la verdadera es la que lanza hechizos.',
  cursedGrove:
    'Brota un bosquecillo que tapa la vista; adentro eres invisible y los rivales quedan débiles.',
  mossCarpet:
    'Zona de 6 m por 6 s a tus pies: tu equipo adentro se cura 4 por segundo y nadie adentro es invisible.',
  weaveIllusion: 'Tu próximo hechizo en 6 s sale sin que el rival vea tu tejido ni el aviso.',
  borrowedShadow: 'Por 6 s eres invisible solo para el rival marcado.',
  magmaForm:
    'Por 5 s eres magma: lento, inmune a ralentizar y enraizar, dejas suelo ardiendo al caminar y quemas a quien te toca. Un golpe de Marea te enfría y termina la forma.',
  surf: 'Por 5 s eres una ola: corres 80% más rápido y atraviesas magos, pero no tejes.',
  deepRoots:
    'Te enraízas tú mismo 4 s: no te mueves, te curas 5 por segundo y tus hechizos llegan 50% más lejos. Un aturdir te arranca.',
  shadowPanther: 'Por 6 s eres una pantera: rápida, con zarpazos que roban vida, pero sin tejer.',
  eruption:
    'Volcán a 8 m por 6 s: corta el paso y cada 0,7 s lanza una roca de 15 que quema sobre el rival más cercano a 5 m. Se ve dónde cae.',
  solarGrenade:
    'Esfera a 8 m por 6 s. Toca ✦ sin tejer para que estalle (40 en 3 m); también estalla si la toca un hechizo tuyo.',
  propulsion:
    '4 s: cada hechizo que lanzas te da un salto de 3 m hacia donde apuntas y deja fuego.',
  monsoon: 'Tormenta de 6 m a 8 m por 5 s: un rayo de 12 por segundo a cada rival adentro.',
  forge: 'Tu próximo hechizo de daño en 6 s hace 50% más.',
  scald:
    'Cono de vapor de 6 m: 10, rompe escudos (Burbuja y Obsidiana sin estallar) y 4 s sin escudos.',
  emberSeed: 'En un aliado a 10 m o en ti, 8 s: al recibir un golpe, explota (40 en 3 m).',
  bonfireSmoke:
    'Columna de 4 m a 6 m por 8 s: quien está adentro no ve afuera ni lo ven desde afuera, y los hechizos instantáneos rivales no lo cruzan.',
  bonfire: 'Fogata de 3 m por 20 s: tu equipo cerca descansa los elementos el doble de rápido.',
  ashHunger: 'Marca 6 s: cada quemadura que le pongas dura el doble y te cura lo que le quema.',
  burningEcho:
    'Tu próximo hechizo en 10 s sale dos veces: la copia sale 1 s después desde el mismo lugar y pega la mitad.',
  overload:
    'Cargas hasta 1,5 s y sueltas tocando ✦ sin tejer: rayo de 15 m que pega de 15 a 40. A carga llena sale solo y aturde 0,5 s.',
  humanRod: '3 s: atraes los proyectiles rivales a 6 m y cada uno te da escudo en vez de daño.',
  shortCircuit:
    'Contraataque: 1 s en guardia. Si un hechizo rival te golpea, no te hace nada y quien lo lanzó queda 1 s aturdido.',
  thunderclap:
    'Estallido de 6 m a tu alrededor: 15 de daño, y por 3 s esos rivales no pueden fijarte; lo que te lancen sale hacia donde miran.',
  totemCircle: 'Tres tótems unidos por rayos por 6 s; quien cruza una línea queda 0,8 s aturdido.',
  thousandSteps: 'Intocable 1,5 s; saltas 4 veces golpeando con 14 a los rivales a 8 m.',
  iceTrack: 'Camino de 12 m por 6 s: quien entra se desliza recto hasta el final, tú incluido.',
  gale: 'Cono de 9 m que apaga invocaciones, trampas y zonas rivales.',
  guidedBolt: 'Un rayo de 35 que diriges 2 s con el pulgar de moverte; mientras tanto no caminas.',
  zipline: 'Cable de 14 m por 8 s: sales por él al instante y tu equipo viaja rápido al tocarlo.',
  acceleratedGrowth:
    '5 m por 4 s a tus pies: tu equipo teje y corre más rápido; tus invocaciones atacan antes.',
  powerGrid:
    'Activa a la vez tus trampas, Granadas, Mandrágoras e invocaciones a 12 m (rayos de 12).',
  rewind: 'Vuelves a donde estabas hace 3 s, con la vida que tenías entonces.',
  instant: 'El rival queda 1,5 s detenido en el tiempo: no se mueve, no actúa y no recibe daño.',
  linkBolt:
    'Une a dos rivales 4 s; con uno solo, lo une a ti. Si se separan a más de 5 m, se aturde 1 s.',
  siphon:
    'Dardo rápido de 8: roba una Esencia; si el rival no tiene, le roba un refuerzo que lleve encima (Forja, Renacer, Savia, Ortiga…).',
  deluge:
    'Zona de 8 m por 6 s donde nadie puede saltar ni teletransportarse, y se apaga el fuego del suelo.',
  reflection: 'Copias el último hechizo del rival: sale en tu próximo lanzamiento en 8 s.',
  waterMirror:
    '1,5 s: todo hechizo rival que te toque (proyectil o instantáneo) vuelve a quien lo lanzó.',
  lilyPads: 'Cuatro hojas en rombo por 10 s; pisando una saltas a la que tengas más adelante.',
  rebirth: 'Si caes en 6 s, vuelves ahí mismo con 40% de vida. Una vez por ronda.',
  depth: '5 s: el daño que recibes no llega de golpe; se reparte en los 5 s siguientes.',
  oblivionMist:
    'Las invocaciones rivales a 8 m pelean para ti por 5 s; después vuelven a su dueño. El Muñeco vudú y la Planta carnívora no.',
  pollen:
    'Nube de 5 m a 7 m por 6 s; si la toca un hechizo con Brasa (de quien sea), explota con 50.',
  giantMushroom:
    'Hongo de 3 m por 10 s que tapa vista y paso; al golpearlo frena a los rivales cercanos.',
  nettle: '6 s: quien te pegue recibe de vuelta la mitad del daño.',
  fertilize: 'Tus invocaciones a 8 m tienen el doble de vida y daño por 6 s.',
  dew: '6 s: cada hechizo que lanzas cura 8 a tu equipo cercano, a ti incluido.',
  drought:
    'Secas el agua a 8 m (muros de hielo, charcos, nieblas, burbujas, mojados) y te curas 8 por cada.',
  graft:
    'Te unes a un aliado 6 s y el daño se reparte. Sin aliado, se lo pones al rival: lo que él se cure, te cura a ti.',
  rot: '5 s: cada curación que reciba el rival le hace daño.',
  wither:
    'Zona de 6 m por 6 s: el rival que termina un Gran hechizo adentro queda enraizado 1,5 s.',
  pickpocket:
    'El próximo hechizo del rival en 6 s no sale: te lo quedas para tu próximo lanzamiento.',
  fatalShadow:
    'Si el rival tiene menos de 25%, cae al instante (con la Profundidad, de a poco); si no, nada.',
  evilEye:
    'Maldición de 5 s: el próximo estado que le pongas dura el doble, salvo los que desarman (aturdir, dormir, silenciar, congelar).',
  oath: '3 s: ni tú ni el rival marcado pueden hacerse daño.',
  thrownShadow: 'Tu sombra vuela 10 m; en 4 s, tocar ✦ sin tejer te lleva a ella.',
  lament: 'Cono de 6 m: por 3 s, los hechizos de esos rivales no hacen daño ni queman.',
  abyssWail:
    '5 s: los proyectiles a 3 m quedan flotando; al terminar salen hacia donde miras, ya tuyos.',
  transfusion:
    'Le pasas al rival tus estados dañinos (quemado, ciego, lento…) con lo que les quedaba.',
  voodooDoll:
    'Un muñeco frente a ti por 8 s, unido al rival marcado por un hilo: todo el daño que le hagas lo recibe él.',
  soulHarvest:
    '15 s: cada caída a 10 m te da Esencia, y también cada golpe tuyo de 15 o más (hasta 3).',
  mandrake: 'Planta escondida para el rival; al pisarla grita: silencia 2 s y lo deja a la vista.',
  vengeance: 'Marca 6 s: si caes o bajas de 20%, el rival marcado recibe 45.',
};
