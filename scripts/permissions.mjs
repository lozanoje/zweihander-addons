/**
 * Permisos de visibilidad de lo que el tracker muestra de cada combatiente.
 */

const PARTY_SIDEBAR_ID = "zweihander-party-sidebar";

/**
 * ¿Tiene el usuario al menos permiso de observador sobre el actor? (el GM siempre).
 * También decide si se ve el umbral exacto en los marcadores de las tarjetas de daño y estrés.
 */
export const canSeeStatus = (actor) => !!actor && actor.testUserPermission(game.user, "OBSERVER");

/** ¿Está activo el módulo zweihander-party-sidebar en este mundo? */
export const isPartySidebarActive = () => !!game.modules.get(PARTY_SIDEBAR_ID)?.active;

/** ¿Es un miembro del grupo? Misma marca que usa zweihander-party-sidebar. */
export const isPartyMember = (actor) => !!actor?.getFlag(game.system.id, "party");

/** ¿Es un personaje (y no un PNJ ni una criatura)? */
export const isCharacter = (actor) => actor?.type === "character";

/**
 * ¿Se le oculta a este usuario la identidad de un objetivo? Una ficha oculta (token oculto) solo la
 * identifica quien ve el estado de su actor, con la misma regla que los PA y el daño (observador del
 * actor, o de alguien del grupo si zweihander-party-sidebar está activo). El GM la ve siempre.
 * @param {TokenDocument|null} tokenDoc
 * @param {(actor: Actor|null|undefined) => boolean} canSee Regla de createCombatStatusPolicy
 */
export const isHiddenTarget = (tokenDoc, canSee) => !!tokenDoc?.hidden && !canSee(tokenDoc.actor);

/**
 * Crea la regla que decide, para este repintado del tracker, si el usuario ve el estado de un
 * actor: los puntos de acción, el daño y el estrés, y también sus listas de armas y hechizos. Se
 * calcula una vez por repintado para no recorrer los actores por cada combatiente.
 *
 *  1. Si NO es un personaje (PNJ, criatura...): quien tiene permiso de observador o superior sobre
 *     el propio actor.
 *  2. Si SÍ es un personaje:
 *     2.1. Con zweihander-party-sidebar activo y el actor en el grupo: quien tiene permiso de
 *          observador o superior sobre alguno de los actores del grupo.
 *     2.2. Si el actor no está en el grupo, o el módulo no está activo: quien tiene permiso de
 *          observador o superior sobre el propio actor.
 *
 * El GM lo ve todo. Poder pulsar es otra cosa: casi siempre exige ser propietario (se comprueba
 * donde se crea cada botón).
 *
 * @returns {(actor: Actor|null|undefined) => boolean}
 */
export function createCombatStatusPolicy() {
  const sidebar = isPartySidebarActive();
  const isGM = !!game.user?.isGM;
  // Solo hace falta saberlo si el módulo está activo; se calcula perezosamente y una sola vez.
  let partyGrant = null;
  const observesSomePartyMember = () =>
    (partyGrant ??= game.actors.some((a) => isPartyMember(a) && canSeeStatus(a)));

  return (actor) => {
    if (!actor) return false;
    if (isGM) return true;
    if (isCharacter(actor) && sidebar && isPartyMember(actor)) return observesSomePartyMember();
    return canSeeStatus(actor);
  };
}
