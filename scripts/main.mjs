import { MODULE_ID, registerTargetSync } from "./targets.mjs";
import { onRenderCombatTracker } from "./combat-tracker.mjs";
import { registerChatTarget } from "./chat-target.mjs";
import { registerCanvasDrop } from "./drag-drop.mjs";
import { registerSpendOnRoll } from "./action-points.mjs";
import { registerReactionCost } from "./ap-reactions.mjs";
import { registerMovementCost } from "./ap-movement.mjs";
import { registerCombatState } from "./combat-state.mjs";
import { registerAttackModifiers } from "./attack-modifiers.mjs";
import { registerStressOnFumble } from "./stress.mjs";
import { registerSpellDialog } from "./spell-roll.mjs";
import { registerAutoStatus } from "./auto-status.mjs";
import { registerReactionSkills } from "./reaction-skills.mjs";
import { registerSounds } from "./sounds.mjs";

Hooks.once("init", () => {
  // Habilidades con las que paran y esquivan los PNJ y las criaturas (ver reaction-skills.mjs). Como el ajuste
  // del sistema «Habilidad de esquiva de criatura»: de mundo, texto y con recarga al cambiarlas.
  game.settings.register(MODULE_ID, "creatureParrySkills", {
    name: "ZWH_ADDONS.Settings.CreatureParrySkills.Name",
    hint: "ZWH_ADDONS.Settings.CreatureParrySkills.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "Combat",
    requiresReload: true
  });

  game.settings.register(MODULE_ID, "creatureDodgeSkills", {
    name: "ZWH_ADDONS.Settings.CreatureDodgeSkills.Name",
    hint: "ZWH_ADDONS.Settings.CreatureDodgeSkills.Hint",
    scope: "world",
    config: true,
    type: String,
    default: "Coordination",
    requiresReload: true
  });
  registerReactionSkills();

  game.settings.register(MODULE_ID, "nameMaxLength", {
    name: "ZWH_ADDONS.Settings.NameMaxLength.Name",
    hint: "ZWH_ADDONS.Settings.NameMaxLength.Hint",
    scope: "client",
    config: true,
    type: Number,
    default: 12,
    range: { min: 4, max: 30, step: 1 },
    onChange: () => refreshTracker()
  });

  game.settings.register(MODULE_ID, "buttonMaxLength", {
    name: "ZWH_ADDONS.Settings.ButtonMaxLength.Name",
    hint: "ZWH_ADDONS.Settings.ButtonMaxLength.Hint",
    scope: "client",
    config: true,
    type: Number,
    default: 6,
    range: { min: 3, max: 12, step: 1 },
    onChange: () => refreshTracker()
  });

  game.settings.register(MODULE_ID, "canvasFollowsSelection", {
    name: "ZWH_ADDONS.Settings.CanvasFollowsSelection.Name",
    hint: "ZWH_ADDONS.Settings.CanvasFollowsSelection.Hint",
    scope: "client",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, "distanceRules", {
    name: "ZWH_ADDONS.Settings.DistanceRules.Name",
    hint: "ZWH_ADDONS.Settings.DistanceRules.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, "itemSounds", {
    name: "ZWH_ADDONS.Settings.ItemSounds.Name",
    hint: "ZWH_ADDONS.Settings.ItemSounds.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });

  game.settings.register(MODULE_ID, "apWarning", {
    name: "ZWH_ADDONS.Settings.ApWarning.Name",
    hint: "ZWH_ADDONS.Settings.ApWarning.Hint",
    scope: "world",
    config: true,
    type: Boolean,
    default: true
  });
});

Hooks.once("ready", () => {
  registerTargetSync();
  registerChatTarget();
  registerCanvasDrop();
  registerSpendOnRoll();
  registerReactionCost();
  registerMovementCost();
  registerCombatState(refreshTracker);
  registerAttackModifiers();
  registerStressOnFumble();
  registerSpellDialog();
  registerAutoStatus();
  registerSounds();
});

Hooks.on("renderCombatTracker", onRenderCombatTracker);

/** Re-render agrupado del tracker. */
// Se repinta el tracker completo, no solo la parte "tracker": en un repintado parcial el contexto
// llega sin initiativeIcon (el icono del dado de iniciativa) y el botón de tirar iniciativa se
// queda con el icono vacío hasta que el sistema repinte por su cuenta.
const refreshTracker = foundry.utils.debounce(() => {
  if (ui.combat?.rendered) ui.combat.render();
}, 100);

// Cambian los objetivos guardados en un token, o su posición/tamaño.
Hooks.on("updateToken", (doc, changes) => {
  const moved = ["x", "y", "width", "height"].some((k) => k in changes);
  const retargeted = changes.flags?.[MODULE_ID] !== undefined;
  // Actores sin vincular: sus estadísticas cambian a través del delta del token.
  const statsChanged = foundry.utils.hasProperty(changes, "delta.system.stats");
  if (moved || retargeted || statsChanged) refreshTracker();
});

// Puntos de acción, daño y estrés. También cuando cambia quién los ve: permisos del actor o su
// pertenencia al grupo (flag de zweihander-party-sidebar), y al crear o borrar actores (cambia si
// el usuario es propietario de algún actor).
Hooks.on("updateActor", (actor, changes) => {
  if (
    foundry.utils.hasProperty(changes, "system.stats") ||
    foundry.utils.hasProperty(changes, "ownership") ||
    foundry.utils.hasProperty(changes, `flags.${game.system.id}.party`)
  ) refreshTracker();
});
Hooks.on("createActor", refreshTracker);
Hooks.on("deleteActor", refreshTracker);
Hooks.on("deleteToken", refreshTracker);
Hooks.on("canvasReady", refreshTracker);

// Cambios en el equipo.
Hooks.on("updateItem", (item, changes) => {
  if (foundry.utils.hasProperty(changes, "system.equipped")) refreshTracker();
});
Hooks.on("createItem", refreshTracker);
Hooks.on("deleteItem", refreshTracker);
