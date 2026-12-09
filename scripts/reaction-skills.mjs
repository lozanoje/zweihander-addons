import { MODULE_ID } from "./targets.mjs";

/**
 * Habilidad con la que parar y esquivar los PNJ y las criaturas.
 *
 * - Personajes: el sistema ya usa lo que pone el desplegable «Parada» / «Esquiva» de la hoja
 *   (system.stats.secondaryAttributes.<parry|dodge>.associatedSkill). Aquí no se toca.
 * - PNJ y criaturas (el modelo de PNJ hereda del de criatura, así que comparten esta lógica): el sistema pone
 *   como habilidad de parada la mejor de TODAS las habilidades basadas en Combate (también las de distancia) y
 *   como esquiva la del ajuste «Habilidad de esquiva de criatura». Aquí se sustituye por la de valor más alto
 *   entre las de los ajustes del módulo «Habilidades de parada / esquiva de criaturas y pnjs».
 */

/** Ajuste del módulo con la lista de habilidades de cada reacción. */
const REACTIONS = { parry: "creatureParrySkills", dodge: "creatureDodgeSkills" };

const normalize = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Entradas de un ajuste: nombres de habilidad o de atributo primario, separados por comas. */
function entriesOf(settingKey) {
  return String(game.settings.get(MODULE_ID, settingKey) ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

/** ¿Encaja la habilidad con la entrada? Por su nombre o por su atributo primario (p. ej. «Combat»). */
const matches = (skill, wanted) =>
  normalize(skill.name) === wanted || normalize(skill.system?.associatedPrimaryAttribute) === wanted;

/**
 * De las habilidades del actor que encajan con alguna entrada, la de valor más alto (atributo primario +
 * bonus, igual que el sistema). En un empate gana la primera: la que va antes en la lista y, si una entrada es
 * un atributo que cubre varias habilidades empatadas, la primera del actor.
 * @returns {{skill: Item, chance: number}|null} Null si no tiene ninguna.
 */
export function bestSkillOf(actor, entries) {
  const taken = new Set();
  let best = null;
  for (const entry of entries) {
    const wanted = normalize(entry);
    for (const skill of actor.items) {
      if (skill.type !== "skill" || taken.has(skill) || !matches(skill, wanted)) continue;
      taken.add(skill);
      const chance = actor.getSkillChance(skill);
      if (!best || chance > best.chance) best = { skill, chance };
    }
  }
  return best;
}

/**
 * Sustituye la habilidad de parada y de esquiva (y su valor, salvo en modo manual, donde el valor lo escribe
 * el GM y es el que usa la tirada) de un PNJ o criatura. Si el ajuste está vacío o el actor no tiene ninguna de
 * sus habilidades, se queda lo que decidió el sistema.
 */
export function applyReactionSkills(actor) {
  const stats = actor?.system?.stats;
  if (!stats?.secondaryAttributes) return;

  for (const [reaction, settingKey] of Object.entries(REACTIONS)) {
    const best = bestSkillOf(actor, entriesOf(settingKey));
    if (!best) continue;
    const attribute = stats.secondaryAttributes[reaction];
    attribute.associatedSkill = best.skill.name;
    if (!stats.manualMode) attribute.value = best.chance;
  }
}

/**
 * Envuelve el modelo de datos de las criaturas (el de PNJ hereda de él y lo llama con super) para que, una vez
 * calculados sus datos derivados, se aplique la regla anterior. Se hace una sola vez.
 */
export function registerReactionSkills() {
  const Creature = CONFIG.Actor?.dataModels?.creature;
  const original = Creature?.prototype?.prepareDerivedData;
  if (typeof original !== "function") {
    console.warn(`${MODULE_ID} | no se encontró el modelo de criatura del sistema: la parada y la esquiva de los PNJ no se ajustan`);
    return;
  }
  if (original.zwhReactionSkills) return;

  const wrapped = function (...args) {
    const result = original.apply(this, args);
    applyReactionSkills(this.parent);
    return result;
  };
  wrapped.zwhReactionSkills = true;
  Creature.prototype.prepareDerivedData = wrapped;
}
