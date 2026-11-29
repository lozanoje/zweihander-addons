import { findCombatant } from "./action-points.mjs";

/**
 * Estados automáticos al llegar a 0 en los marcadores:
 *
 * - Daño a 0: el actor muere. Se hace lo mismo que el botón «Marcar derrotado» del Combat Tracker:
 *   el combatiente pasa a derrotado y el actor recibe el estado especial de derrotado
 *   (CONFIG.specialStatusEffects.DEFEATED, «¡Muerto!») como superposición. Vale dentro y fuera de combate.
 * - Estrés a 0 en combate: el actor queda «¡Incapacitado!». No es lo mismo que derrotado: es un estado
 *   normal (id `incapacitated`) y el combatiente no se marca como derrotado.
 *
 * Solo se aplican (no se quitan al recuperar el marcador). Los vehículos no tienen estrés y quedan fuera.
 */

const DAMAGE = "system.stats.secondaryAttributes.damageCurrent.value";
const PERIL = "system.stats.secondaryAttributes.perilCurrent.value";

const INCAPACITATED = "incapacitated";

export function registerAutoStatus() {
  // Actores vinculados.
  Hooks.on("updateActor", (actor, changes, options, userId) => onStatsChanged(actor, changes, userId));

  // Actores sin vincular: sus estadísticas cambian a través del delta del token.
  Hooks.on("updateToken", (tokenDoc, changes, options, userId) => {
    if (changes?.delta) onStatsChanged(tokenDoc.actor, changes.delta, userId);
  });
}

/** Solo reacciona el cliente que hizo el cambio (tiene permiso sobre el actor y evita duplicados). */
function onStatsChanged(actor, changes, userId) {
  if (!actor || userId !== game.user.id || actor.type === "vehicle") return;

  const get = (path) => foundry.utils.getProperty(changes, path);
  const current = (path) => Number(foundry.utils.getProperty(actor, path));

  if (get(DAMAGE) !== undefined && current(DAMAGE) <= 0) markDefeated(actor);
  if (get(PERIL) !== undefined && current(PERIL) <= 0) markIncapacitated(actor);
}

/** Combatientes del combate activo que representan a este actor. */
function combatantsOf(actor) {
  return (game.combat?.combatants ?? []).filter((c) => c.actor === actor || (c.actor && c.actor.uuid === actor.uuid));
}

/**
 * Igual que «Marcar derrotado» (CombatTracker): combatiente derrotado + estado de derrotado en el actor
 * como superposición (en la ficha de Zweihander, «¡Muerto!»).
 */
export async function markDefeated(actor) {
  const defeatedId = CONFIG.specialStatusEffects?.DEFEATED ?? "dead";
  try {
    for (const combatant of combatantsOf(actor)) {
      if (!combatant.defeated) await combatant.update({ defeated: true });
    }
    if (!actor.statuses?.has(defeatedId)) {
      await actor.toggleStatusEffect(defeatedId, { active: true, overlay: true });
    }
  } catch (err) {
    console.error(`zweihander-addons | no se pudo marcar como derrotado a ${actor.name}`, err);
  }
}

/** ¿Existe el estado en CONFIG.statusEffects? (el sistema lo rellena como objeto por id; el núcleo lo define como lista) */
function statusExists(id) {
  const effects = CONFIG.statusEffects;
  if (!effects) return false;
  return Array.isArray(effects) ? effects.some((s) => s.id === id) : !!effects[id] || Object.values(effects).some((s) => s?.id === id);
}

/** Estrés a 0 en combate: estado «¡Incapacitado!» (no se marca como derrotado). */
export async function markIncapacitated(actor) {
  if (!findCombatant(actor)) return;
  if (!statusExists(INCAPACITATED)) return;
  try {
    if (!actor.statuses?.has(INCAPACITATED)) await actor.toggleStatusEffect(INCAPACITATED, { active: true });
  } catch (err) {
    console.error(`zweihander-addons | no se pudo incapacitar a ${actor.name}`, err);
  }
}
