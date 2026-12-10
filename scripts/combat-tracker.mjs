import { MODULE_ID, applyStoredTargets, getTargetIds, tokenImage } from "./targets.mjs";
import { rollWeaponAttack } from "./weapon-roll.mjs";
import { makeWeaponDraggable, registerDropTarget } from "./drag-drop.mjs";
import { createCombatStatusPolicy, isHiddenTarget } from "./permissions.mjs";
import {
  aimLevel, channelLevel, cycleAim, cycleChannel, isLocalized, isMagicVisible, isVisible, modifiersOf,
  toggleLocalized, toggleMagicVisible, toggleVisible, attackMessageOf, spellMessageOf
} from "./combat-state.mjs";
import { buildAttackLine, buildDamageLine, buildSpellLine, buildStressLine } from "./combat-rows.mjs";
import { SPELL_COST, principleKey, rollSpellCast, spellsOf } from "./spell-roll.mjs";
import { waitTurn } from "./combat-wait.mjs";
import { aimBonus } from "./attack-modifiers.mjs";

/**
 * Armas que se muestran como botones:
 * - "character": solo las equipadas (system.equipped === true).
 * - Resto de tipos ("npc", "creature"): no tienen la etiqueta equipped, así que
 *   se muestran todos sus items de tipo "weapon".
 */
export function listedWeapons(actor) {
  const weapons = actor.items.filter((item) => item.type === "weapon");
  return actor.type === "character"
    ? weapons.filter((item) => item.system?.equipped === true)
    : weapons;
}

const truncate = (text, max) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

/**
 * Estructura del tracker de Zweihander (src/templates/app/combat/tracker.hbs):
 *   li.combatant > img.token-image, .token-name, .token-resource, .token-initiative
 *
 * La fila se añade como último hijo del <li>, que pasa a poder partirse en líneas
 * (flex-wrap). Así la primera línea (imagen, nombre + iconos, valores) queda igual
 * que sin fila, y la fila ocupa toda la segunda línea hasta el final, alineada con
 * el nombre.
 */
export function onRenderCombatTracker(app, html) {
  const root = html instanceof HTMLElement ? html : html[0];
  const combat = app.viewed ?? game.combat;
  if (!root || !combat) return;

  // Quién ve PA, daño, estrés y las listas de armas y hechizos: se calcula una vez por repintado.
  const canSee = createCombatStatusPolicy();

  root.querySelectorAll("li.combatant[data-combatant-id]").forEach((li) => {
    li.querySelectorAll(".zwh-addons, .zwh-tracks, .zwh-combat-toggle, .zwh-magic-toggle, .zwh-wait-toggle").forEach((el) => el.remove());
    li.classList.remove("zwh-has-row", "zwh-has-tracks");

    const combatant = combat.combatants.get(li.dataset.combatantId);
    if (!combatant) return;

    // Cualquier combatiente puede recibir un arma arrastrada como objetivo.
    registerDropTarget(li, app);

    // Botón espada (Combate): muestra/oculta las filas 2, 3 y 4.
    addCombatToggle(li, combatant);

    // Botón Esperar: va después de espada y grimorio (el grimorio se inserta luego, justo tras la espada).
    addWaitToggle(li, combatant, combat);

    // Marcadores de daño y estrés, en vertical a la derecha del retrato.
    const tracks = canSee(combatant.actor) ? buildTracks(combatant.actor) : null;
    if (tracks) {
      li.classList.add("zwh-has-tracks");
      li.append(tracks);
    }

    const row = buildRow(combatant, combat, canSee);
    if (!row) {
      if (tracks) watchLayout(li, () => { placeTracks(li); ensureRollButton(li); });
      return;
    }

    // Evita que los clics activen el combatiente.
    for (const type of ["click", "dblclick", "pointerdown"]) {
      row.addEventListener(type, (ev) => ev.stopPropagation());
    }

    li.classList.add("zwh-has-row");
    li.append(row);

    // Botón grimorio (Magia): muestra/oculta las filas de magia, justo a la derecha de la espada.
    if (row.querySelector(".zwh-magic")) addMagicToggle(li, combatant);

    // Con los cuadrados de PA bajo el retrato sobran el número de PA y los botones de
    // devolver/gastar punto de acción de la primera fila.
    if (row.querySelector(".zwh-ap")) removeNativeActionPoints(li);

    // Alinear la fila con el bloque del nombre y colocar los marcadores. Al abrir el mundo el
    // tracker aún no tiene layout (pestaña oculta / imágenes sin cargar), así que se mide ahora
    // y se vuelve a medir cada vez que cambia el tamaño del <li> o del retrato.
    watchLayout(li, () => alignRow(li, row));
  });
}

/** Quita de la primera fila el número de PA y los botones Devolver/Gastar punto de acción del sistema. */
function removeNativeActionPoints(li) {
  li.querySelector('[data-action="refundActionPoint"]')?.remove();
  li.querySelector('[data-action="spendActionPoint"]')?.remove();
  li.querySelector(".token-resource")?.remove();
}

/** Ejecuta fn ahora y cada vez que cambie el tamaño del <li> o de su retrato. */
function watchLayout(li, fn) {
  fn();
  const observer = new ResizeObserver(fn);
  observer.observe(li);
  const img = li.querySelector(".token-image");
  if (img) observer.observe(img);
}

/**
 * Coloca los elementos que dependen de la geometría real del combatiente:
 *  - la segunda línea empieza donde empieza el nombre; los PA, si los hay, ocupan el hueco del
 *    retrato (centrados bajo él) y el resto de la fila arranca alineado con el nombre;
 *  - el marco llega hasta el borde derecho del combatiente (en algunos temas el contenido del
 *    <li> termina antes de donde se ve el borde, y la fila se quedaba corta);
 *  - el panel de daño y estrés queda justo a la derecha del retrato, en vertical.
 */
function alignRow(li, row) {
  const name = li.querySelector(".token-name");
  if (!name || !row.isConnected) return;

  // El panel de marcadores desplaza el nombre, así que va antes de medir.
  placeTracks(li, row);

  const nameRect = name.getBoundingClientRect();
  if (!nameRect.width) return; // oculto: el observer reintentará al mostrarse

  row.style.marginLeft = "0px";
  row.style.marginRight = "0px";
  const rowRect = row.getBoundingClientRect();
  const offset = Math.max(0, nameRect.left - rowRect.left);

  // Hasta el borde derecho visible del combatiente (menos un pequeño margen).
  const liRect = li.getBoundingClientRect();
  const edge = liRect.right - parseFloat(getComputedStyle(li).borderRightWidth || 0) - EDGE_GAP;
  const extra = Math.round(edge - rowRect.right);
  if (extra > 1) row.style.marginRight = `${-extra}px`;

  const lead = row.querySelector(":scope > .zwh-ap-lead");
  if (!lead) {
    row.style.marginLeft = `${offset}px`;
  } else {
    const imgWidth = li.querySelector(".token-image")?.getBoundingClientRect().width || 0;
    const width = imgWidth > 0 && imgWidth <= offset ? imgWidth : offset;
    lead.style.width = `${width}px`;
    lead.style.marginRight = `${offset - width}px`;
    sizeActionPoints(lead, width);
  }

  ensureRollButton(li);
}

/**
 * El botón de tirar iniciativa (d20) es del sistema y debe verse siempre. Dos casos de respaldo:
 *  - su icono llega vacío (url("")): se le pone el d20 estándar de Foundry;
 *  - está oculto o con tamaño cero: se muestra con un estilo propio.
 * Se aplican por clase (zwh-roll-fix / zwh-roll-icon) y se mantienen una vez puestos.
 */
function ensureRollButton(li) {
  const btn = li.querySelector(".token-initiative button.roll, .token-initiative .combatant-control.roll");
  if (!btn || !li.getBoundingClientRect().width || btn.classList.contains("zwh-roll-fix")) return;
  const style = getComputedStyle(btn);
  const rect = btn.getBoundingClientRect();

  if (/^url\((""|''|)\)$/.test(style.backgroundImage.trim())) {
    // getRoute respeta el prefijo de ruta del servidor (routePrefix); un url() relativo en el CSS
    // se resolvería contra la carpeta del módulo, no contra la raíz de Foundry.
    const route = (path) => foundry.utils.getRoute?.(path) ?? `/${path}`;
    btn.style.setProperty("--zwh-roll-icon", `url("${route("icons/svg/d20-grey.svg")}")`);
    btn.style.setProperty("--zwh-roll-icon-hover", `url("${route("icons/svg/d20.svg")}")`);
    btn.classList.add("zwh-roll-icon");
  }

  const hidden =
    style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0 ||
    rect.width < 4 || rect.height < 4;
  if (hidden) btn.classList.add("zwh-roll-fix");
}

/**
 * Ajusta el lado de los cuadrados de PA para que quepan bajo el retrato, sea cual sea el máximo
 * de PA (3, 4, 5...): entre 6 y 12 px.
 */
function sizeActionPoints(lead, width) {
  const ap = lead.querySelector(".zwh-ap");
  const count = ap?.children.length;
  if (!count) return;
  const available = width - AP_PADDING * 2 - (count - 1) * AP_GAP;
  const size = Math.max(AP_MIN, Math.min(AP_MAX, Math.floor(available / count)));
  ap.style.setProperty("--zwh-ap-box", `${size}px`);
}

/** Relleno y separación (px) del bloque de PA, y límites del lado de cada cuadrado. */
const AP_PADDING = 3;
const AP_GAP = 2;
const AP_MIN = 6;
const AP_MAX = 12;

/** Margen (px) entre el final de las filas y el borde del combatiente. */
const EDGE_GAP = 6;

/** Separación (px) del panel de marcadores con el borde superior del combatiente, el retrato y el nombre. */
const TRACKS_TOP = 3;
const TRACKS_GAP = 3;

/**
 * Panel de daño y estrés: justo a la derecha del retrato, en vertical. Empieza arriba del
 * combatiente y baja hasta el final de los PA (si los hay), repartiendo los cuadrados; el
 * nombre se aparta lo justo para no pisarlo.
 * @param {HTMLElement} li
 * @param {HTMLElement} [row] Segunda línea, si existe (para alinear con los PA)
 */
function placeTracks(li, row) {
  const panel = li.querySelector(":scope > .zwh-tracks");
  const img = li.querySelector(".token-image");
  const name = li.querySelector(".token-name");
  if (!panel || !img || !name) return;
  const imgRect = img.getBoundingClientRect();
  if (!imgRect.width) return; // oculto: el observer reintentará al mostrarse

  const liRect = li.getBoundingClientRect();
  const border = parseFloat(getComputedStyle(li).borderTopWidth || 0);
  const left = Math.round(imgRect.right - liRect.left + TRACKS_GAP);
  li.style.setProperty("--zwh-tracks-left", `${left}px`);
  li.style.setProperty("--zwh-tracks-top", `${TRACKS_TOP}px`);

  // Alto: el natural, o el necesario para llegar al final de los PA.
  panel.style.height = "";
  const natural = panel.getBoundingClientRect().height;
  const ap = row?.querySelector(".zwh-ap");
  if (ap) {
    const wanted = ap.getBoundingClientRect().bottom - (liRect.top + border + TRACKS_TOP);
    if (wanted > natural) panel.style.height = `${Math.round(wanted)}px`;
  }

  // El nombre empieza tras el panel.
  name.style.marginLeft = "0px";
  const panelRight = panel.getBoundingClientRect().right;
  const nameLeft = name.getBoundingClientRect().left;
  name.style.marginLeft = `${Math.max(0, Math.round(panelRight + TRACKS_GAP - nameLeft))}px`;
}

/**
 * Botón "Combate" (espada) justo después de "Resaltar ficha" en la primera fila.
 * Cada clic muestra u oculta el marco con las filas 2, 3 y 4.
 */
function addCombatToggle(li, combatant) {
  const controls = li.querySelector(".combatant-controls");
  if (!controls) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "inline-control combatant-control icon fa-solid fa-swords zwh-combat-toggle";
  btn.classList.toggle("active", isVisible(combatant.id));
  btn.dataset.tooltip = game.i18n.localize("ZWH_ADDONS.Combat");
  btn.setAttribute("aria-label", game.i18n.localize("ZWH_ADDONS.Combat"));

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const shown = toggleVisible(combatant.id);
    btn.classList.toggle("active", shown);
    li.querySelector(".zwh-combat:not(.zwh-magic)")?.classList.toggle("zwh-collapsed", !shown);
    // La fila vacía (sin PA ni marco visible) se oculta por CSS; el alto del <li> cambia solo.
  });

  const anchor =
    controls.querySelector('[data-action="pingCombatant"]') ??
    controls.querySelector('[data-action="toggleDefeated"]');
  if (anchor) anchor.after(btn);
  else controls.prepend(btn);
}

/** Botón "Magia" (grimorio) a la derecha del botón espada. Muestra u oculta el marco de magia. */
function addMagicToggle(li, combatant) {
  const controls = li.querySelector(".combatant-controls");
  if (!controls) return;

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "inline-control combatant-control icon fa-solid fa-book-sparkles zwh-magic-toggle";
  btn.classList.toggle("active", isMagicVisible(combatant.id));
  btn.dataset.tooltip = game.i18n.localize("ZWH_ADDONS.Magic");
  btn.setAttribute("aria-label", game.i18n.localize("ZWH_ADDONS.Magic"));

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    const shown = toggleMagicVisible(combatant.id);
    btn.classList.toggle("active", shown);
    li.querySelector(".zwh-magic")?.classList.toggle("zwh-collapsed", !shown);
  });

  const anchor = controls.querySelector(".zwh-combat-toggle") ?? controls.querySelector('[data-action="pingCombatant"]');
  if (anchor) anchor.after(btn);
  else controls.prepend(btn);
}

/**
 * Botón "Esperar" (flecha abajo) en la primera fila, a la derecha de los botones de Combate y Magia.
 * Lo ven todos. Sin coste de PA; solo se puede pulsar en el turno del propio combatiente y solo
 * quien lo controla (el resto lo ve en gris).
 */
function addWaitToggle(li, combatant, combat) {
  if (!combatant.actor) return;
  const controls = li.querySelector(".combatant-controls");
  if (!controls) return;

  const owner = combatant.actor.isOwner;
  const label = game.i18n.localize("ZWH_ADDONS.Mode.Wait") + (owner ? "" : ` · ${game.i18n.localize("ZWH_ADDONS.NotOwner")}`);
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `inline-control combatant-control icon ${ICON_WAIT} zwh-wait-toggle`;
  btn.dataset.tooltip = label;
  btn.setAttribute("aria-label", label);
  btn.disabled = !(owner && combat.started && combat.combatant?.id === combatant.id);
  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    waitTurn(combat, combatant);
  });

  const anchor = controls.querySelector(".zwh-magic-toggle") ?? controls.querySelector(".zwh-combat-toggle");
  if (anchor) anchor.after(btn);
  else controls.append(btn);
}

/**
 * Segunda línea del combatiente: [PA bajo el retrato] [marco gris con las filas 2, 3 y 4].
 *   fila 2: [diana] [targets] [espadas] [armas]
 *   fila 3: resultado de su último ataque y botones (solo si hay tarjeta de ataque)
 *   fila 4: último daño, marcador y botones (solo si hay tarjeta de daño)
 */
function buildRow(combatant, combat, canSee) {
  const row = document.createElement("div");
  row.className = "zwh-addons zwh-row";

  const ap = canSee(combatant.actor) ? buildActionPoints(combatant.actor) : null;

  const lines = [
    buildTargetsLine(combatant, combat, canSee),
    buildAttackLine(combatant),
    buildDamageLine(combatant),
    buildStressLine(combatant)
  ].filter(Boolean);
  // Marco de magia (botón grimorio): hechizos con canalizar y resultado del último hechizo.
  const magicLines = [buildMagicLine(combatant, combat, canSee), buildSpellLine(combatant)].filter(Boolean);
  if (!ap && !lines.length && !magicLines.length) return null;

  if (ap) {
    const lead = document.createElement("div");
    lead.className = "zwh-ap-lead";
    lead.append(ap);
    row.append(lead);
  }

  if (lines.length || magicLines.length) {
    const frames = document.createElement("div");
    frames.className = "zwh-frames";
    if (lines.length) {
      const frame = document.createElement("div");
      frame.className = "zwh-combat";
      frame.classList.toggle("zwh-collapsed", !isVisible(combatant.id));
      frame.append(...lines);
      frames.append(frame);
    }
    if (magicLines.length) {
      const magic = document.createElement("div");
      magic.className = "zwh-combat zwh-magic";
      magic.classList.toggle("zwh-collapsed", !isMagicVisible(combatant.id));
      magic.append(...magicLines);
      frames.append(magic);
    }
    row.append(frames);
  }
  return row;
}

/** Fila 2: objetivos, armas y, a su derecha, localizar y apuntar. */
function buildTargetsLine(combatant, combat, canSee) {
  const targets = buildTargets(combatant, combat, canSee);
  // Quien no ve la lista de armas, ve solo la que se ha usado en el ataque que muestra la fila siguiente.
  const fullList = buildWeapons(combatant, canSee);
  const weapons = fullList.length ? fullList : buildUsedWeapon(combatant, canSee);
  const modes = buildModeButtons(combatant);
  if (!targets.length && !weapons.length && !modes.length) return null;

  const line = document.createElement("div");
  line.className = "zwh-line zwh-line-targets";
  if (targets.length) {
    line.append(icon("fa-solid fa-bullseye", "ZWH_ADDONS.Targets"), ...targets);
  }
  if (weapons.length) {
    line.append(icon("fa-solid fa-swords", "ZWH_ADDONS.Weapons"), ...weapons);
  }
  line.append(...modes);
  return line;
}

/* ---------------- Localizar y apuntar (y el icono de esperar) ---------------- */

/** Iconos de los botones de la fila 2 y del botón Esperar de la primera fila (cámbialos aquí si prefieres otros). */
const ICON_LOCALIZED = "fa-solid fa-head-side";
const ICON_AIM = "fa-solid fa-eye";
const ICON_WAIT = "fa-solid fa-arrow-down";

function modeButton(iconClasses, extraClass) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `zwh-mode inline-control ${extraClass}`;
  const i = document.createElement("i");
  i.className = iconClasses;
  btn.append(i);
  return btn;
}

/**
 * - Cabeza: ataque localizado (rojo al activarse): cuesta 2 PA y no se puede parar ni esquivar.
 * - Ojo: apuntar; cada clic cicla 1 (naranja, +10, 1 PA) -> 2 (rojo, +20, 2 PA) -> desactivado.
 * Los ve todo el mundo; solo los pulsa quien controla al combatiente (el resto, en gris).
 * Esperar ya no está aquí: es el botón de la primera fila.
 */
function buildModeButtons(combatant) {
  if (!combatant.actor) return [];
  const owner = combatant.actor.isOwner;
  const note = owner ? "" : ` · ${game.i18n.localize("ZWH_ADDONS.NotOwner")}`;

  // Localizado
  const head = modeButton(ICON_LOCALIZED, "zwh-mode--localized");
  head.classList.toggle("active", isLocalized(combatant.id));
  head.dataset.tooltip = game.i18n.localize("ZWH_ADDONS.Mode.Localized") + note;
  if (owner) {
    head.addEventListener("click", (ev) => {
      ev.stopPropagation();
      head.classList.toggle("active", toggleLocalized(combatant.id));
    });
  } else {
    head.disabled = true;
  }

  // Apuntar
  const aim = modeButton(ICON_AIM, "zwh-mode--aim");
  const badge = document.createElement("span");
  badge.className = "zwh-mode-badge";
  aim.append(badge);
  const paintAim = (level) => {
    aim.classList.toggle("aim-1", level === 1);
    aim.classList.toggle("aim-2", level === 2);
    aim.classList.toggle("active", level > 0);
    badge.textContent = level ? String(level) : "";
    aim.dataset.tooltip = (level
      ? game.i18n.format("ZWH_ADDONS.Mode.AimLevel", { bonus: aimBonus(level), ap: level })
      : game.i18n.localize("ZWH_ADDONS.Mode.Aim")) + note;
  };
  paintAim(aimLevel(combatant.id));
  if (owner) {
    aim.addEventListener("click", (ev) => {
      ev.stopPropagation();
      paintAim(cycleAim(combatant.id));
    });
  } else {
    aim.disabled = true;
  }

  return [head, aim];
}

function icon(classes, tooltipKey) {
  const i = document.createElement("i");
  i.className = `${classes} zwh-icon`;
  i.dataset.tooltip = game.i18n.localize(tooltipKey);
  return i;
}

/* ---------------- Magia ---------------- */

/** Hechizos de un actor usuario de magia: cualquier actor (character, npc, creature) con items de tipo spell. */
export const listedSpells = (actor) => spellsOf(actor);

/** Primera línea del marco de magia: objetivos, hechizos y, tras ellos, canalizar. */
function buildMagicLine(combatant, combat, canSee) {
  // Quien no ve la lista de hechizos, ve solo el que se ha lanzado (el de la fila siguiente).
  const fullList = buildSpells(combatant, canSee);
  const spells = fullList.length ? fullList : buildUsedSpell(combatant, canSee);
  if (!spells.length) return null;

  const line = document.createElement("div");
  line.className = "zwh-line zwh-line-magic";
  const targets = buildTargets(combatant, combat, canSee);
  if (targets.length) line.append(icon("fa-solid fa-bullseye", "ZWH_ADDONS.Targets"), ...targets);
  line.append(icon("fa-solid fa-book-sparkles", "ZWH_ADDONS.Spells"), ...spells);
  line.append(buildChannelButton(combatant)); // todos lo ven; solo su propietario lo puede pulsar
  return line;
}

/** Botones de hechizo: igual que las armas (nombre abreviado, se pueden arrastrar sobre un objetivo). */
/* ---------------- Lo que se ha usado, aunque la lista esté oculta ---------------- */

/**
 * Arma ("weaponId") o hechizo ("spellId") concretos de una tarjeta de tirada, buscados en el actor
 * que la lanzó. Devuelve null si no se puede saber (tarjeta sin ese dato o objeto borrado).
 */
export function usedItemOf(message, key) {
  const data = message?.flags?.zweihander?.skillTestData;
  const id = data?.testConfiguration?.[key];
  const actor = id && data?.actorUuid ? fromUuidSync(data.actorUuid) : null;
  return actor?.items?.get(id) ?? null;
}

/** Botón sin acción con el nombre de lo usado (nombre cortado como el resto de armas y hechizos). */
function usedButton(item, extraClass = "") {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = `zwh-weapon zwh-weapon--used inline-control ${extraClass}`.trim();
  btn.textContent = truncate(item.name, game.settings.get(MODULE_ID, "nameMaxLength"));
  btn.dataset.tooltip = item.name;
  btn.disabled = true;
  return btn;
}

/** El arma del último ataque del combatiente, si su lista de armas está oculta. */
function buildUsedWeapon(combatant, canSee) {
  if (!combatant.actor || canSee(combatant.actor)) return [];
  const item = usedItemOf(attackMessageOf(combatant.id), "weaponId");
  return item ? [usedButton(item)] : [];
}

/** El hechizo del último lanzamiento del combatiente, si su lista de hechizos está oculta. */
function buildUsedSpell(combatant, canSee) {
  if (!combatant.actor || canSee(combatant.actor)) return [];
  const item = usedItemOf(spellMessageOf(combatant.id), "spellId");
  return item ? [usedButton(item, "zwh-spell")] : [];
}

function buildSpells(combatant, canSee) {
  const actor = combatant.actor;
  if (!actor || !canSee(actor)) return [];

  // Los ve quien puede observar al actor; solo su propietario puede lanzarlos.
  const isOwner = actor.isOwner;

  const max = game.settings.get(MODULE_ID, "nameMaxLength");
  return listedSpells(actor).map((spell) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "zwh-weapon zwh-spell inline-control";
    btn.textContent = truncate(spell.name, max);
    const key = principleKey(spell);
    btn.dataset.tooltip = `${spell.name} · ${spell.system?.principle ?? ""} (${key ? SPELL_COST[key] : "?"} PA)`;
    if (isOwner) {
      btn.addEventListener("click", () =>
        rollSpellCast(spell, {
          beforeRoll: () => applyStoredTargets(combatant.token),
          channel: channelLevel(combatant.id)
        })
      );
      makeWeaponDraggable(btn, spell, combatant);
    } else {
      btn.disabled = true;
    }
    return btn;
  });
}

/** Canalizar: cada clic cicla 1 (naranja claro) -> 2 (naranja oscuro) -> 3 (rojo) -> desactivado. Cuesta 1 PA en cualquier nivel. */
function buildChannelButton(combatant) {
  const owner = !!combatant.actor?.isOwner;
  const note = owner ? "" : ` · ${game.i18n.localize("ZWH_ADDONS.NotOwner")}`;
  const btn = modeButton("fa-solid fa-wand-magic-sparkles", "zwh-mode--channel");
  const badge = document.createElement("span");
  badge.className = "zwh-mode-badge";
  btn.append(badge);

  const paint = (level) => {
    for (let n = 1; n <= 3; n++) btn.classList.toggle(`channel-${n}`, level === n);
    btn.classList.toggle("active", level > 0);
    badge.textContent = level ? String(level) : "";
    btn.dataset.tooltip = (level
      ? `${game.i18n.localize(`ZWEI.rolls.channel${level}`)} · 1 PA`
      : game.i18n.localize("ZWH_ADDONS.Mode.Channel")) + note;
  };
  paint(channelLevel(combatant.id));
  if (owner) {
    btn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      paint(cycleChannel(combatant.id));
    });
  } else {
    btn.disabled = true;
  }
  return btn;
}

/* ---------------- Targets ---------------- */

function buildTargets(combatant, combat, canSee) {
  // combat.scene puede ser null (combates no ligados a una escena): se usa la
  // escena del propio token, que es siempre la que lo contiene.
  const sourceDoc = combatant.token ?? canvas.scene?.tokens.get(combatant.tokenId);
  const scene = sourceDoc?.parent ?? combat.scene;
  if (!sourceDoc || !scene) return [];

  const sameScene = scene.id === canvas.scene?.id;
  const entries = [];

  for (const id of getTargetIds(sourceDoc)) {
    const targetDoc = scene.tokens.get(id);
    if (!targetDoc) continue;

    // Ficha oculta que el usuario no puede identificar: solo una interrogación, sin imagen ni nombre
    // y sin resaltarla ni centrar la vista en ella.
    if (isHiddenTarget(targetDoc, canSee)) {
      const unknown = document.createElement("span");
      unknown.className = "zwh-target zwh-target--unknown";
      unknown.textContent = "?";
      unknown.dataset.tooltip = game.i18n.localize("ZWH_ADDONS.TargetUnknown");
      entries.push(unknown);
      continue;
    }

    const entry = document.createElement("span");
    entry.className = "zwh-target";

    const img = document.createElement("img");
    img.src = tokenImage(targetDoc);
    img.alt = targetDoc.name;
    img.dataset.tooltip = targetDoc.name;
    entry.append(img);

    const token = sameScene ? targetDoc.object : null;
    entry.addEventListener("pointerenter", () => token?._onHoverIn?.(new Event("hover")));
    entry.addEventListener("pointerleave", () => token?._onHoverOut?.(new Event("hover")));
    // Como "Resaltar ficha" del tracker: ping en el lienzo y centrar la vista, solo si el usuario ve la ficha.
    entry.addEventListener("click", () => {
      if (!token) return;
      if (!token.visible) {
        ui.notifications.warn(game.i18n.format("ZWH_ADDONS.TargetInvisible", { name: targetDoc.name }));
        return;
      }
      canvas.ping(token.center);
      canvas.animatePan({ x: token.center.x, y: token.center.y });
    });

    entries.push(entry);
  }
  return entries;
}

/* ---------------- Armas ---------------- */

function buildWeapons(combatant, canSee) {
  const actor = combatant.actor;
  if (!actor || !canSee(actor)) return [];

  // Las ve quien puede observar al actor; solo su propietario puede tirar.
  const isOwner = actor.isOwner;

  const max = game.settings.get(MODULE_ID, "nameMaxLength");
  return listedWeapons(actor).map((weapon) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "zwh-weapon inline-control";
    btn.textContent = truncate(weapon.name, max);
    btn.dataset.tooltip = weapon.name;
    if (isOwner) {
      // El ataque va contra los objetivos que muestra la fila del combatiente (los guardados en su token).
      // Los modificadores (localizado, apuntar) son los que estén activados en ese momento.
      btn.addEventListener("click", () =>
        rollWeaponAttack(weapon, {
          beforeRoll: () => applyStoredTargets(combatant.token),
          attackerToken: combatant.token?.object,
          ...modifiersOf(combatant.id)
        })
      );
      makeWeaponDraggable(btn, weapon, combatant);
    } else {
      btn.disabled = true;
    }
    return btn;
  });
}

/* ---------------- Puntos de acción, daño y estrés ---------------- */

/** Claves de ZWEI.damageOptions / perilOptions / altPerilOptions (config.js del sistema). */
const DAMAGE_KEYS = ["slain", "grievously", "seriously", "moderately", "lightly", "unharmed"];
const PERIL_KEYS = ["incapacitated", "ignore3", "ignore2", "ignore1", "imperiled", "unhindered"];
const ALT_PERIL_KEYS = ["incapacitated", "penalty20", "penalty10", "penalty5", "imperiled", "unhindered"];

function box(on, extraClass = "") {
  const el = document.createElement("span");
  el.className = `zwh-box ${extraClass}${on ? " on" : ""}`.trim();
  return el;
}

/**
 * Valor de PA tras pulsar el cuadrado número k (1 = el primero): si ya es justo el último
 * encendido (value === k) se apaga y queda k - 1; si no, el marcador pasa a mostrar k.
 * Con 3 encendidos y pulsar el 1 queda 1; pulsarlo otra vez deja 0; con 0 y pulsar el 3 quedan 3.
 */
export const apClickValue = (value, k) => (value === k ? k - 1 : k);

/**
 * Puntos de acción: cuadrados amarillos llenos = disponibles, vacíos = gastados. Quien controla al
 * actor puede pulsarlos para ajustar sus PA al valor que muestra el marcador (de 0 al máximo).
 */
function buildActionPoints(actor) {
  const ap = actor.system?.stats?.actionPoints;
  if (!ap) return null;
  const value = Math.max(0, ap.value ?? 0);
  const total = Math.max(ap.max ?? 0, value);
  if (!total) return null;

  const el = document.createElement("div");
  el.className = "zwh-ap";
  el.dataset.tooltip = `${game.i18n.localize("ZWH_ADDONS.AP.Label")}: ${value}/${ap.max ?? total}`;

  const squares = [];
  for (let i = 0; i < total; i++) {
    const square = box(i < value, "zwh-box--ap");
    squares.push(square);
    if (actor.isOwner) {
      square.classList.add("zwh-box--click");
      square.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const current = Math.max(0, actor.system?.stats?.actionPoints?.value ?? 0);
        const next = apClickValue(current, i + 1);
        squares.forEach((sq, n) => sq.classList.toggle("on", n < next)); // respuesta inmediata
        actor.update({ "system.stats.actionPoints.value": next });
      });
    }
    el.append(square);
  }
  return el;
}

/**
 * Daño (corazón) y estrés (ojo): dos columnas verticales, una por pista, con un cuadrado por estado.
 * Abajo el peor estado (abatido/incapacitado) y arriba el mejor; los verdes son los niveles que
 * quedan y el de abajo se pone naranja cuando el valor llega a 0.
 */
function buildTracks(actor) {
  const sa = actor.system?.stats?.secondaryAttributes;
  if (!sa?.damageCurrent && !sa?.perilCurrent) return null;

  const el = document.createElement("div");
  el.className = "zwh-tracks";

  if (sa.damageCurrent) {
    el.append(trackColumn("fa-solid fa-heart", sa.damageCurrent.value, DAMAGE_KEYS, "ZWEI.actor.secondary.damagetracker"));
  }
  if (sa.perilCurrent) {
    const alt = game.settings.get("zweihander", "alternativePerilSystem");
    el.append(trackColumn("fa-solid fa-eye", sa.perilCurrent.value, alt ? ALT_PERIL_KEYS : PERIL_KEYS, "ZWEI.actor.secondary.periltracker"));
  }
  return el;
}

function trackColumn(iconClasses, current, keys, titleKey) {
  const value = Math.min(Math.max(Math.round(current ?? 0), 0), keys.length - 1);
  const col = document.createElement("div");
  col.className = "zwh-track";
  col.dataset.tooltip = `${game.i18n.localize(titleKey)}: ${game.i18n.localize(`ZWEI.actor.conditions.${keys[value]}`)}`;

  // De arriba (mejor estado) a abajo (posición 0 = abatido/incapacitado).
  for (let n = keys.length - 1; n >= 0; n--) {
    const el = box(n >= 1 && n <= value);
    if (n === 0 && value === 0) el.classList.add("zwh-box--danger");
    col.append(el);
  }

  const i = document.createElement("i");
  i.className = `${iconClasses} zwh-track-icon`;
  col.append(i);
  return col;
}
