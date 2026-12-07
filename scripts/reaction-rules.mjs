import { attackInfoOf } from "./attack-modifiers.mjs";
import { meleeCapable } from "./distance.mjs";

/**
 * Reglas de las reacciones (parar y esquivar) contra un ataque con arma.
 *
 * - Un ataque cuerpo a cuerpo se puede parar.
 * - Un ataque a distancia (o arrojadizo) se puede esquivar, o parar solo con un escudo.
 * - Esquivar un ataque cuerpo a cuerpo está permitido: las reglas lo permiten y el sistema ofrece
 *   siempre los dos botones. Ponlo a false si tu mesa solo quiere permitir parar en melee.
 */
export const DODGE_ALLOWED_VS_MELEE = true;

const normalize = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

/** Ids de la cualidad «Defensiva» en los compendios del sistema (valen aunque el nombre esté traducido). */
const DEFENSIVE_IDS = ["8FWfohgwFCFmsfFR", "MOdmQSHaD5PS1qhh"];

/** Nombres de la cualidad en los idiomas conocidos (ya normalizados). */
const DEFENSIVE_NAMES = ["defensive", "defensiva", "defensiv", "defensif"];

/** ¿Es este UUID la cualidad «Defensiva»? Por id del compendio o, si no, por el nombre del documento. */
function isDefensive(uuid) {
  if (!uuid || typeof uuid !== "string") return false;
  if (DEFENSIVE_IDS.includes(uuid.split(".").pop())) return true;
  let doc = null;
  try {
    doc = fromUuidSync(uuid, { strict: false });
  } catch {
    return false; // compendio sin indexar
  }
  return DEFENSIVE_NAMES.includes(normalize(doc?.name));
}

/**
 * ¿Lleva el actor un escudo? Un objeto de tipo "armor" con la cualidad «Defensiva» en
 * system.qualities. En un personaje tiene que estar equipado; en el resto (PNJ, criaturas) esa
 * característica no existe, así que vale con tenerlo.
 */
export function hasShield(actor) {
  if (!actor?.items) return false;
  const character = actor.type === "character";
  return actor.items.some(
    (item) =>
      item.type === "armor" &&
      (!character || item.system?.equipped === true) &&
      (item.system?.qualities ?? []).some(isDefensive)
  );
}

/**
 * ¿Es el ataque a distancia (incluye arrojadizas)? Se usa el modo guardado al atacar (cuerpo a
 * cuerpo, arrojadiza, a distancia; tiene en cuenta si estaban trabados). Si no se guardó (reglas
 * de distancia desactivadas, sin objetivo...), se deduce del arma usada.
 */
export function isRangedAttack(attackMessage) {
  const mode = attackInfoOf(attackMessage).mode;
  if (mode) return mode !== "melee";

  const data = attackMessage?.flags?.zweihander?.skillTestData;
  const weaponId = data?.testConfiguration?.weaponId;
  const actor = weaponId && data?.actorUuid ? fromUuidSync(data.actorUuid) : null;
  const weapon = actor?.items?.get(weaponId);
  return !!weapon?.system?.ranged?.value && !meleeCapable(weapon);
}

/**
 * Motivo (clave de traducción) por el que el defensor no puede usar esa reacción contra el ataque
 * por las reglas del combate (no por permisos), o null si puede.
 * @param {ChatMessage} attackMessage
 * @param {"parry"|"dodge"} kind
 * @param {Actor|null} defender Actor del primer objetivo
 */
export function reactionRuleBlock(attackMessage, kind, defender) {
  const ranged = isRangedAttack(attackMessage);
  if (kind === "parry" && ranged && !hasShield(defender)) return "ZWH_ADDONS.Row.BlockedNoShield";
  if (kind === "dodge" && !ranged && !DODGE_ALLOWED_VS_MELEE) return "ZWH_ADDONS.Row.BlockedDodgeMelee";
  return null;
}
