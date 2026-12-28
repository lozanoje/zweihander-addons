import { SOUND_ENTRIES } from "./sound-library.mjs";
import { MODULE_ID } from "./targets.mjs";

/**
 * Sonidos de armas y hechizos con la biblioteca de PSFX.
 *
 * Suenan cuando aparece en el chat una tarjeta de un arma o un hechizo: ataque o lanzamiento,
 * daño, u objeto enviado al chat desde la ficha. Solo actúa si el módulo psfx está activo.
 */

const PSFX_ID = "psfx";
const VOLUME = 0.8;

/** Minúsculas y sin tildes, para comparar nombres. */
const normalize = (text) => String(text ?? "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

// De la clave más larga a la más corta: «ballesta de repetición» antes que «ballesta».
const PATTERNS = Object.entries(SOUND_ENTRIES)
  .sort(([a], [b]) => b.length - a.length)
  .map(([name, sounds]) => ({
    regex: new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(normalize(name))}(?![\\p{L}\\p{N}])`, "u"),
    sounds
  }));

/** Nombre del arma o hechizo de la tarjeta, o null si el mensaje no es de un objeto. */
function itemName(message) {
  const data = message.flags?.zweihander;
  const test = data?.skillTestData;
  const damage = data?.weaponTestData;

  let actorUuid;
  let itemId;
  if (test?.testType === "weapon") [actorUuid, itemId] = [test.actorUuid, test.testConfiguration?.weaponId];
  else if (test?.testType === "spell") [actorUuid, itemId] = [test.actorUuid, test.testConfiguration?.spellId];
  else if (damage) [actorUuid, itemId] = [damage.actorUuid, damage.weaponId];
  if (itemId) return fromUuidSync(actorUuid)?.items.get(itemId)?.name ?? null;

  // Otras tiradas (habilidad, parada, esquiva, estrés) no suenan.
  if (data) return null;

  // Objeto enviado al chat desde la ficha: el sistema no le pone flags, solo el título de la tarjeta.
  const html = new DOMParser().parseFromString(message.content ?? "", "text/html");
  return html.querySelector(".title-and-subtitle .title")?.textContent ?? null;
}

function playItemSound(message) {
  // Solo el autor lo lanza, y se reparte a los demás por el socket.
  if (!message.isAuthor || !game.settings.get(MODULE_ID, "itemSounds")) return;

  const name = normalize(itemName(message));
  if (!name) return;
  const match = PATTERNS.find(({ regex }) => regex.test(name));
  if (!match) return;

  const src = match.sounds[Math.floor(Math.random() * match.sounds.length)];
  // En susurros y tiradas ocultas solo lo oyen sus destinatarios.
  const socketOptions = message.whisper.length ? { recipients: [...message.whisper] } : true;
  foundry.audio.AudioHelper.play({ src, volume: VOLUME, autoplay: true }, socketOptions);
}

export function registerSounds() {
  if (!game.modules.get(PSFX_ID)?.active) return;
  Hooks.on("createChatMessage", playItemSound);
}
