# Spec de tests: <Feature> (`<PREFIJO>`)

**Qué se prueba:** `<ruta o función>` (`<archivo>:<línea>`)
**Entradas:** …
**Salidas y efectos:** … (filas escritas, cookies, requests al proveedor, cambios en el DOM)
**Errores posibles:** 400 entrada inválida, 401 sin sesión, 403 origen o permiso, 429 límite, 502 proveedor, …
**Niveles:** `client` (Vitest + happy-dom) · `server` (Vitest + node + D1 en memoria) · `navegador` (manual)
**Tipos:** H feliz · B límite · N negativo · E borde · S estado/secuencia

## Casos

| ID        | Tipo | Nivel  | Dado / entrada | Esperado           | Estado | Test |
| --------- | ---- | ------ | -------------- | ------------------ | ------ | ---- |
| `<P>-H01` | H    | server | …              | 200, …             | todo   |      |
| `<P>-B01` | B    | server | …              | …                  | todo   |      |
| `<P>-N01` | N    | server | …              | 400 `{error: "…"}` | todo   |      |
| `<P>-E01` | E    | client | …              | …                  | todo   |      |
| `<P>-S01` | S    | client | …              | …                  | todo   |      |

Estado: `todo` · `covered` (test existente) · `new` (escrito para esta spec) · `open` (comportamiento sin definir, ver preguntas) · `wontfix` (con motivo).

## Preguntas abiertas

Comportamientos que el código no define. Nunca se resuelven suponiendo.

1. …

## Tests existentes sin caso asociado

- …
