/**
 * Permisos de visibilidad de los datos de estado (PA, daño, estrés).
 */

const PARTY_SIDEBAR_ID = "zweihander-party-sidebar";

/**
 * Estos datos solo se muestran a quien al menos observa al actor (el GM siempre), para no
 * revelar a los jugadores el estado de los PNJ. También lo usa el marcador de umbral de daño,
 * que no se amplía con las reglas de `createCombatStatusPolicy`.
 */
export const canSeeStatus = (actor) => !!actor && actor.testUserPermission(game.user, "OBSERVER");

/** ¿Está activo el módulo zweihander-party-sidebar en este mundo? */
export const isPartySidebarActive = () => !!game.modules.get(PARTY_SIDEBAR_ID)?.active;

/** ¿Es un miembro del grupo? Misma marca que usa zweihander-party-sidebar. */
export const isPartyMember = (actor) => !!actor?.getFlag(game.system.id, "party");

/** ¿Es un personaje (y no un PNJ ni una criatura)? */
export const isCharacter = (actor) => actor?.type === "character";

/**
 * Crea la regla que decide, para este repintado del tracker, si se muestran los PA, el daño y el
 * estrés de un actor. Se calcula una vez por repintado para no recorrer los actores por cada
 * combatiente.
 *
 * Con zweihander-party-sidebar activo:
 *   - si el usuario es al menos observador de algún miembro del grupo: se muestran los de TODO
 *     el grupo;
 *   - si no lo es: como siempre.
 * Sin zweihander-party-sidebar:
 *   - si el usuario es al menos observador de algún personaje (`character`): se muestran los de
 *     TODOS los personajes. Observar un PNJ o una criatura no activa esta regla;
 *   - si no lo es: como siempre.
 *
 * "Como siempre" es `canSeeStatus`: lo que el usuario ya observa se sigue viendo (también PNJ y
 * criaturas), así que esta regla solo amplía lo visible. Poder pulsar los PA sigue exigiendo ser
 * propietario del actor concreto (se comprueba donde se crean los cuadrados de PA).
 *
 * @returns {(actor: Actor|null|undefined) => boolean}
 */
export function createCombatStatusPolicy() {
  const sidebar = isPartySidebarActive();
  const inScope = sidebar ? isPartyMember : isCharacter;
  const granted = game.actors.some((a) => inScope(a) && canSeeStatus(a));

  return (actor) => {
    if (!actor) return false;
    if (canSeeStatus(actor)) return true;
    return granted && inScope(actor);
  };
}
