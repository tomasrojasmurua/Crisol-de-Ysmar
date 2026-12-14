export {
  BOT_LEVELS,
  BotController,
  type BotLevel,
  type BotProfile,
  type BotStyle,
} from './ai/bot';
export { findPath, navigationWork } from './ai/navigation';
export { canAct, canWeave } from './combat/statuses';
export type { Controller, Intent } from './controllers/intent';
export {
  ELEMENT_IDS,
  type ElementId,
  isElementId,
  neighborsOf,
  opposingOf,
} from './elements';
export { createMatch, duelSetup, type MatchSetup, type WizardSetup } from './match/createMatch';
export {
  createHighlightTracker,
  finishHighlightRound,
  type Highlight,
  type HighlightRules,
  type HighlightTracker,
  recordHighlights,
} from './match/highlights';
export { isBurned, liveRules } from './match/liveMap';
export {
  createLogRound,
  MATCH_LOG_ROW_LIMIT,
  type MatchLogRound,
  recordLogRound,
} from './match/matchLog';
export {
  createMatchStats,
  favoriteSpell,
  type MatchStats,
  recordMatchStats,
  type WizardMatchStats,
} from './match/matchStats';
export { isSolid, solidMechanisms, touchMechanisms } from './match/mechanisms';
export {
  type GameMode,
  modeSetup,
  playerCount,
  teamCount,
} from './match/modes';
export { lineBlocked, obstacleAt, placeInArena } from './match/obstacles';
export { probeSpell, type SpellProbe } from './match/probe';
export {
  type AimTarget,
  autoTarget,
  currentTarget,
  isAlive,
  isDazzledBy,
  isHiddenFrom,
  nearestEnemy,
  wizardById,
} from './match/queries';
export {
  decideRoundWinner,
  isStanding,
  roundPhase,
  zoneRadiusAt,
} from './match/round';
export { createSeries, recordRound, type SeriesState } from './match/series';
export type {
  Aura,
  Beast,
  Bond,
  Boon,
  Bubble,
  ChainStrike,
  Current,
  DeathRule,
  Deferred,
  Drown,
  Echo,
  EntityId,
  Fallen,
  Field,
  FieldMode,
  FireRain,
  GameEvent,
  GrownTree,
  GuidedBolt,
  HeldSpell,
  MatchState,
  Mechanism,
  Obsidian,
  PastSample,
  Portal,
  Projectile,
  ProjectileTrait,
  Pyre,
  RoundPhase,
  Shrine,
  SpellEntity,
  SpellPayload,
  StatusInstance,
  Stepper,
  Stream,
  Strike,
  StrikeEffect,
  Summon,
  SummonKind,
  SummonLoan,
  Sweeper,
  SweeperMode,
  Tempest,
  Tether,
  ThornRing,
  ThornRush,
  Trap,
  Wall,
  Wizard,
  Zone,
  ZoneEffect,
} from './match/state';
export { type IntentsByWizard, stepMatch } from './match/step';
export { walkTarget } from './match/walk';
export type { Vec2 } from './math/vec2';
export * as vec2 from './math/vec2';
export { affinityPatch, combineMods, type ModsPatch, type WizardMods } from './mods';
export type {
  BeastRules,
  BeastStats,
  Camp,
  ChainLink,
  ChainRules,
  ComboId,
  DeathRules,
  ElementCombo,
  GameRules,
  GuardianRules,
  MapLayout,
  MechanismSolid,
  MechanismSpec,
  Obstacle,
  RoundRules,
  ShrineRules,
  StatusId,
} from './rules';
export { STATUS_IDS } from './rules';
export { FixedStepClock, TICK_MS, TICK_RATE } from './sim/fixedStep';
export { SeededRng } from './sim/rng';
export { SPELL_IDS, SPELL_WEAVES, type SpellId, spellOf } from './spells/catalog';
export { PLACED_SPELLS, placedShape } from './spells/placed';
export type { SpellRules } from './spells/spellRules';
export { type Knowledge, knowsElement, mayWeave, weaveLimit } from './weaving/knowledge';
export {
  MAX_WEAVE_LENGTH,
  SPELL_FORM_BY_ELEMENT,
  type SpellForm,
  type Weave,
  weaveKey,
} from './weaving/weave';
