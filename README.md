# Zweihander Addons

Módulo para Foundry VTT v14 + sistema Zweihander (probado contra el código de la 5.8.3).

Añade al Combat Tracker, justo debajo de los iconos de cada contendiente, **una sola fila**:

`[diana] [fichas de sus objetivos] [espadas] [armas equipadas]`

- **Objetivos:** cada vez que marcas un target mientras tienes un token seleccionado, ese token guarda
  tus objetivos en un flag propio (`flags.zweihander-addons.targets`). Si no tienes ningún token
  seleccionado, se guardan en los tokens de tu personaje. Al seleccionar un único token, los objetivos
  del lienzo pasan a ser los que ese token tiene guardados, para que lienzo y asistente coincidan
  (se puede desactivar en los ajustes).
- **Armas:** botones con el nombre (abreviado, configurable) de las armas con `system.equipped = true`.
  Al pulsar se abre el diálogo de tirada del sistema. Las ven quienes pueden observar al actor (ver «Quién ve y quién puede pulsar cada cosa») y solo las puede pulsar su propietario; para el resto aparecen desactivadas. Quien no ve la lista ve únicamente el arma usada en el último ataque, en gris.
- **Arrastrar y soltar:** se pueden arrastrar ataques sobre otros contendientes del asistente de combate o sobre tokens en el lienzo y los pondrá como objetivo y hará la tirada.

Añade a las tarjetas de ataque y daño el icono del objetivo

Gestión de puntos de acción:

- Ataque. Resta 1 PA al atacar con el botón de arma, también al arrastrarla sobre un contendiente o un token. El PA se resta cuando la tirada se crea, así que si cancelas el diálogo de tirada no se cobra.
- Esquivar y parar. Resta 1 PA desde los botones de la tarjeta de ataque, al actor que tira la reacción (el mismo que elige el sistema: personaje o token seleccionado).
- Movimiento. Con M igual al movimiento del actor (secondaryAttributes.movement.value), al arrastrar un token resta 1 PA de 1 a M casillas, 2 PA de M+1 a 2M y 3 PA de 2M+1 a 3M. Más allá de 3M sigue el mismo patrón (4 PA, etc.).

Notas:

- Solo en combate iniciado. Se cuenta únicamente para combatientes del combate activo ya empezado; moverse o tirar fuera de combate no gasta PA.
- Un movimiento = una operación de arrastre. Cada arrastre de token se cuenta por sus casillas totales, no acumulado en el turno.
- El teclado no cuenta, porque cada pulsación es una operación de una casilla y cobraría 1 PA por paso.
- Casillas, no distancia. Uso el número de casillas del movimiento, y la distancia de la escena solo si no hay rejilla.
- Volver a tirar no cuesta PA, y esquivar o parar desde otra vía distinta a los botones de la tarjeta tampoco.


## Quién ve y quién puede pulsar cada cosa

**Ver el estado de un actor** (puntos de acción, daño y estrés, y sus listas de armas y hechizos):

1. Si **no** es un personaje (PNJ, criatura...): quien tiene permiso de **observador** (o superior) sobre ese actor.
2. Si es un **personaje**:
   - con `zweihander-party-sidebar` **activo** y el personaje en el grupo: quien tiene permiso de observador o superior sobre **algún** actor del grupo;
   - si no (el personaje no está en el grupo, o el módulo no está activo): quien tiene permiso de observador o superior sobre **ese** actor.
3. El GM lo ve todo.

«Actor del grupo» es el marcado como miembro en `zweihander-party-sidebar` (su flag `party`). Un módulo instalado pero desactivado cuenta como no activo.

| Elemento | Quién lo ve | Quién puede pulsarlo |
| --- | --- | --- |
| Pestañas de ataque (espadas) y magia (grimorio) | Todos. La de magia solo si hay una lista de hechizos visible o se ha lanzado un hechizo | Todos (solo despliegan) |
| Esperar | Todos | Propietario del combatiente, en su turno (el resto, en gris) |
| Puntos de acción | Regla de visibilidad | Propietario del actor |
| Marcadores de daño y estrés | Regla de visibilidad | Nadie |
| Objetivos | Todos. Una ficha **oculta** sale como «?», sin imagen ni nombre, salvo para quien ve el estado de su actor (la regla de visibilidad de arriba); sin sidebar, quien observa a ese actor | Todos: resaltan la ficha en el lienzo y centran la vista, solo si el usuario ve esa ficha. El «?» no se puede pulsar |
| Armas y hechizos | Regla de visibilidad; si no, solo el usado en el último ataque o hechizo, en gris | Propietario |
| Localizado, apuntar y canalizar | Todos | Propietario (el resto, en gris) |
| Resultado del ataque o hechizo | Todos | Nadie |
| Repetir | Todos | Propietario de quien tira. Un crítico y una pifia no se pueden repetir (en gris) |
| Parar y esquivar | Todos | Propietario del **primer objetivo** (ver reglas abajo) |
| Daño | Todos | Propietario de quien ataca |
| Explotar | Todos | Propietario de quien ataca |
| Aplicar daño | Todos | Propietario de quien ataca o de alguno de los objetivos |
| Aplicar estrés (pifia) | Todos | Propietario de quien tuvo la pifia |
| Contrahechizo | Todos | Propietario del objetivo del hechizo |
| Gotas de sangre y rayos de estrés | Todos | Nadie |

Lo que no se puede pulsar aparece en gris. En la tarjeta de ataque y en la de hechizo se muestran siempre los botones aunque no sean posibles.

**Parar y esquivar.** Un ataque cuerpo a cuerpo se puede parar. Un ataque a distancia (o arrojadizo) se puede esquivar, o parar **solo con un escudo**: un objeto de tipo `armor` con la cualidad «Defensiva» en `system.qualities` (se reconoce por el id de los compendios del sistema o por el nombre; en un personaje tiene que estar equipado, en un PNJ o criatura basta con tenerlo). Tampoco se puede parar ni esquivar un ataque crítico, localizado ni de pólvora. Esquivar un ataque cuerpo a cuerpo está permitido (las reglas lo permiten); `DODGE_ALLOWED_VS_MELEE` en `scripts/reaction-rules.mjs` lo cambia.

Notas:

- Que los botones de las tarjetas funcionen sigue dependiendo también del sistema: pulsan el botón de la tarjeta de chat, que el sistema habilita según el personaje asignado o la ficha seleccionada. Un botón del tracker nunca está más habilitado de lo que lo está el de la tarjeta; estas reglas solo añaden grises.
- Lo de los objetivos ocultos vale también para el icono de objetivo de las tarjetas de ataque y de daño del chat (imagen y nombres del tooltip). Se decide al pintar la tarjeta, así que si luego cambian los permisos o se muestra la ficha, hay que recargar el chat para que lo refleje.
- Las gotas y los rayos los ve todo el mundo, pero el umbral exacto (y el nombre del objetivo) solo aparece en el tooltip de quien puede observar al actor.
- Foundry puede no enviar a un jugador los actores sobre los que no tiene ningún permiso; de esos no hay nada que mostrar aunque la regla lo permita. Con permiso Limitado sí llegan.
- El tracker se repinta solo cuando cambian los permisos de un actor, su pertenencia al grupo, un objeto equipado o se crean o borran actores. Activar o desactivar `zweihander-party-sidebar` requiere recargar el mundo.
- Ya no existe el ajuste «Armas solo para propietarios»: la visibilidad de las listas la decide la regla de arriba.

## Habilidad con la que se para y se esquiva

Al pulsar Parar o Esquivar, la tirada la hace el sistema con la habilidad que tenga asignada el actor que reacciona:

- **Personajes:** la que pone en su hoja el desplegable «Parada» o «Esquiva». El módulo no lo toca.
- **PNJ y criaturas:** el sistema usa como parada la mejor de **todas** sus habilidades basadas en Combate (también las de distancia: un PNJ con buen arco para con «A simples dist») y como esquiva la del ajuste del sistema «Habilidad de esquiva de criatura». La hoja de PNJ comparte esta lógica con la de criatura.

Dos ajustes del módulo permiten cambiarlo para PNJ y criaturas. Son de texto, con las habilidades separadas por comas, y piden recargar al cambiarlos (igual que el ajuste del sistema):

- **«Habilidades de parada de criaturas y pnjs»** (por defecto `Combat`).
- **«Habilidades de esquiva de criaturas y pnjs»** (por defecto `Coordination`).

Cada entrada puede ser el nombre de una habilidad o un atributo primario: `Combat` incluye todas las habilidades basadas en Combate, con independencia de su nombre. El PNJ o la criatura usa la habilidad de **valor más alto** (atributo primario + bonus) entre las que tenga de la lista. Si hay empate gana la primera de la lista (con un atributo que cubre varias habilidades empatadas, la primera del actor). Si el ajuste está vacío, o el actor no tiene ninguna de las habilidades, se queda lo que decidía el sistema. Con los valores por defecto el resultado es el del sistema, salvo en un empate exacto entre habilidades de combate: el sistema se queda con la última y aquí gana la primera. Por ejemplo, `Simple Melee, Martial Melee` evita que un PNJ pare con su arco.

La habilidad y el valor de parada y esquiva que muestra la hoja de esos actores siguen la misma regla, para que coincidan con la tirada. En un PNJ o criatura con el modo manual activado solo cambia la habilidad: el valor lo escribe el GM y es el que usa la tirada.

Cómo hacen que Parar, Esquivar y Daño actúen sobre el objetivo

Cada botón del tracker pulsa el botón correspondiente de la tarjeta de chat, así que se ejecuta la acción real del sistema (incluido el aviso de puntos de acción). Antes de pulsar:

Parar y Esquivar: seleccionan el token del primer objetivo del ataque, porque el sistema tira por el token seleccionado. Ese token se queda seleccionado después.
Daño: pone como targets del usuario los del ataque, porque el sistema los toma de ahí.
Repetir, Explotar y Aplicar: pulsan directamente; Repetir respeta Mayús (diálogo de tirada).

Un botón del tracker aparece desactivado cuando el de la tarjeta lo está, y si fallara en el momento de pulsarlo, muestra un aviso.

Cosas a tener en cuenta
El marcador y el sistema difieren en un punto. El sistema calcula los pasos como «daño menos UD, entre 6, más 1», así que un daño igual a UD ya cuenta como 1 paso. Tu regla dice «menor o igual a UD: corazón verde», por lo que en ese borde el marcador y lo que hace «Aplicar» no coinciden. Implementé tu regla tal cual. Si prefieres que el marcador siga el cálculo del sistema, es cambiar dos comparaciones.
Necesita la tarjeta de chat. Las acciones funcionan si la tarjeta está pintada en el chat (lo está por defecto). Si no lo está, el botón avisa de que no está disponible.
Quién ve el marcador. Lo ve todo el mundo, pero el umbral exacto solo en el tooltip de quien puede observar al actor objetivo (el GM siempre), para no revelar el de los PNJ.
Anchura. En una barra lateral estrecha, la fila 3 de un éxito parte en dos líneas (Repetir y Parar, luego Esquivar y Daño). Si quieres que quepa en una, puedo dejar solo iconos con tooltip.

Qué hace ahora

Si ya se tiró esa reacción contra el ataque, Parar o Esquivar pasa a pulsar el «Volver a tirar» de la tarjeta de esa tirada, así que se comporta igual que en el chat:

gasta fortuna o desgracia y no tira si no queda;
reutiliza la dificultad, y solo abre el diálogo con Mayús;
no cuesta PA;
queda desactivado cuando el chat no deja repetir (una pifia);
el tooltip pasa a decir «Parar · Volver a tirar», y el botón conserva el color de su último resultado.

La primera vez sigue siendo como antes (tira la reacción sobre el objetivo y cobra 1 PA). Si repites varias veces, el botón apunta siempre a la tarjeta de la tirada más reciente.

Cosas a tener en cuenta
Quién puede repetir. El sistema activa el «Volver a tirar» de una tarjeta para el GM o para quien controle a ese actor en el momento en que se pinta la tarjeta. Si un jugador no tenía seleccionado al defensor entonces, el botón saldrá desactivado en el tracker igual que en el chat.
Tarjeta borrada. Si borras del chat la tarjeta de esa tirada, el botón vuelve a tirar de cero como la primera vez.

## Magia

Los actores con hechizos (cualquier item de tipo `spell`, sea `character`, `npc` o `creature`) son usuarios de magia y tienen un botón **grimorio** a la derecha de la espada que despliega el marco de magia:

- **Hechizos:** botones con el nombre abreviado (mismo ajuste que las armas). Al pulsar se abre el diálogo de tirada del sistema (`item.system.roll()`). También se pueden **arrastrar** sobre un contendiente del asistente o un token del lienzo (también sobre uno mismo) para fijarlo como objetivo.
- **PA:** generalista y pueril 1 PA, menor 2 PA, mayor 3 PA. El principio se reconoce en español, inglés y alemán (y con los nombres de `ZWEI.rolls.principetypes` del idioma activo). Se cobra al crearse la tirada; volver a tirar no cuesta.
- **Dificultad:** el diálogo se abre con la dificultad del principio (generalista/pueril +10, menor 0, mayor -10).
- **Canalizar:** botón (varita) tras los hechizos; cada clic cicla 1 (naranja claro), 2 (naranja oscuro), 3 (rojo) y apagado. Preselecciona «Un paso / Dos pasos / Tres pasos» en el diálogo. Cualquier nivel cuesta 1 PA (además del hechizo).
- **Resultado:** Éxito / Fallo / Pifia con los colores habituales, «Volver a tirar» y **Contrahechizo**.
- **Contrahechizo:** activo solo si el hechizo es un éxito normal (con crítico, fallo o pifia queda en gris) y su objetivo es usuario de magia (distinto del lanzador y controlado por el usuario). Tras tirarlo, el botón toma el color del resultado, como Parar y Esquivar. Cuesta 1 PA al objetivo y abre una prueba de su habilidad de magia con la dificultad contraria a la elegida para el hechizo (sin contar el bono de canalizar).

## Distancias

Al atacar con un arma desde el tracker (clic o arrastrando) se mide la distancia entre el token atacante y su objetivo (primer target) en casillas libres: adyacentes = 0 = **trabados**. Cada casilla vale `scene.grid.distance` metros. Si no se puede atacar, se avisa con un mensaje y no se gasta nada. Se puede desactivar con el ajuste «Reglas de distancia en los ataques».

| Tipo de arma | Cómo se distingue | Regla |
|---|---|---|
| Cuerpo a cuerpo | Sin alcance (`ranged.value` falso): se usa trabado o a 1 metro | Solo trabado (0). Con la cualidad **Alcance**, también a **1 metro** como máximo (con 5 m por casilla, a una casilla ya no llega). |
| A distancia | Con alcance (`ranged.value` verdadero) | Corto: hasta F (sin penalización). Medio: hasta 2F (−10%). Largo: hasta 3F (−20%). Extremo: hasta 4F (−30% y sin dados de Furia). Más allá no se puede. F = bono del atributo de la fórmula del arma (p. ej. [PB]) + bono de distancia. |
| **Arrojadiza** | A distancia con la cualidad Arrojadiza | Solo alcance corto. Si el objetivo está trabado y el arma se puede usar cuerpo a cuerpo (cuchillo, lanza…), se ataca cuerpo a cuerpo. |
| **Pólvora** (cualidad) | — | Se puede disparar trabado y el ataque no se puede parar ni esquivar. |

Estar **trabado con alguien** (el objetivo u otro actor) impide usar armas arrojadizas y a distancia (salvo Pólvora). Cuentan los tokens adyacentes con disposición distinta a la del atacante, que no estén ocultos ni derrotados. Un arma se considera usable cuerpo a cuerpo si su habilidad es de cuerpo a cuerpo o su tipo es «Melee…».

La dificultad del diálogo se preselecciona (se suma a la de apuntar). A distancia extrema, «Dado de Furia adicional» se ajusta para que el daño no lleve dados de Furia. Las cualidades se reconocen en español, inglés y por su id de compendio.

## Estados automáticos

- **Daño a 0:** el actor muere. Se hace lo mismo que el botón «Marcar derrotado» del Combat Tracker: el combatiente pasa a derrotado y el actor recibe el estado «¡Muerto!» (`CONFIG.specialStatusEffects.DEFEATED`) como superposición. Vale dentro y fuera de combate.
- **Estrés a 0 en combate:** el actor recibe el estado «¡Incapacitado!». No es lo mismo que derrotado: es un estado normal y el combatiente no se marca como derrotado.
- Funciona con actores vinculados y sin vincular (por el delta del token). Los vehículos no tienen estrés y quedan fuera. Los estados solo se aplican: no se quitan al recuperar el marcador.

## Sonidos

Si el módulo [PSFX](https://foundryvtt.com/packages/psfx) está instalado y activo, al aparecer en el chat un arma o un hechizo (ataque, lanzamiento, daño u objeto enviado desde la ficha) suena un efecto al azar de su categoría. También suenan los ataques de criatura del compendio de perfiles de ataque. Se reconoce por el **nombre del objeto en español** (la lista está en `scripts/sound-library.mjs`). Se puede desactivar en los ajustes. Si usabas la macro de sonidos, deja de ejecutarla para que no suenen dos veces.

## Movimiento sin PA

Si el actor no tiene PA suficientes para mover y se acepta el aviso, el movimiento se ejecuta igualmente y los PA quedan en 0. Para diagnosticar problemas: `CONFIG.debug.zweihanderAddons = true` en la consola del navegador muestra cada paso.

## Instalación

Instala con este manifiesto: ```https://raw.githubusercontent.com/lozanoje/zweihander-addons/main/module.json```

## Big warning

This module has been coded using AI, whatever it might implies for you. So use at your own risk!