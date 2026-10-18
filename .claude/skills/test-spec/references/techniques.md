# Técnicas de diseño de tests

Técnicas de caja negra (programa ISTQB Foundation) aplicadas a Frangaflix. Usarlas en este orden;
cada una encuentra un tipo distinto de bug.

## 1. Particiones de equivalencia

Dividir cada entrada en clases que el código debería tratar igual; un caso por clase alcanza.
Incluir siempre las clases **inválidas**: de ahí salen los 400.

Ejemplo: `season` en `/api/frame/season`:

| Clase                         | ¿Válida? | Caso |
| ----------------------------- | -------- | ---- |
| entero entre 1 y 1000         | sí       | H    |
| 0                             | no       | N    |
| mayor a 1000                  | no       | N    |
| no numérico (`"uno"`, `"1a"`) | no       | N    |
| ausente                       | no       | N    |

## 2. Valores límite

Los bugs se juntan en los bordes. Para cada límite, probar **justo debajo, en el límite y justo
arriba**.

Ejemplo: usuario de 2 a 32 caracteres → 1 (rechaza), 2 (acepta), 32 (acepta), 33 (rechaza).
Ejemplo: 10 intentos por usuario → el intento 10 pasa, el 11 devuelve 429, después de 15 minutos
vuelve a pasar.

## 3. Tablas de decisión

Cuando se combinan condiciones, listar las combinaciones relevantes; cada columna es un caso.

Ejemplo: `/api/account/admin/users`:

| hay sesión | cuenta activa | es `ADMIN_USERNAME` | esperado |
| ---------- | ------------- | ------------------- | -------- |
| no         | –             | –                   | 401      |
| sí         | no            | –                   | 401      |
| sí         | sí            | no                  | 403      |
| sí         | sí            | sí                  | 200      |

Colapsar columnas solo cuando el código corta antes (decir por qué).

## 4. Transiciones de estado

Cuando el resultado depende de lo que pasó antes: listar estados y transiciones, probar cada
transición válida y al menos una inválida. Incluir **atomicidad**: si falla un paso intermedio,
¿qué queda?

Ejemplo: reproductor `sin fuente → cargando → reproduciendo → error → siguiente fuente`. ¿Qué pasa
si el usuario cambia de episodio mientras carga? La respuesta vieja no debe pisar la nueva.

## 5. Adivinanza de errores

Casos que salen de la experiencia y del historial de bugs del proyecto (ver checklists): lo que se
rompió antes es lo primero que se vuelve a probar.
