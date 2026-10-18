---
description: Aplicar arreglos de un reporte de /audit de a un hallazgo, mostrando cada diff antes.
argument-hint: <reporte o hallazgo(s); vacío = último reporte de esta conversación>
---

# /apply-fix

Arreglar solo los hallazgos del reporte o los que nombre el usuario; cualquier otra cosa que se vea
va al resumen.

## Por hallazgo

1. Reformularlo en una línea (qué, dónde, por qué importa).
2. Leer el archivo y quién lo llama.
3. Mostrar el cambio como diff y esperar confirmación.
4. Aplicarlo y explicar por qué resuelve el hallazgo.

De a uno, salvo que el usuario pida agruparlos.

## Restricciones

- Seguir `@rules/rules.md`, `@practices/practices.md` y la skill de la capa.
- El cambio más chico que lo arregle; sin refactors alrededor.
- Hallazgo de confianza baja: confirmar que es real antes de tocar código.
- No editar tests existentes salvo que se pida; avisar si el arreglo invalida alguno.
- Un arreglo de bug o seguridad lleva un test de regresión que falla sin el arreglo.
- Si el arreglo amerita registro, crear o actualizar la tarea `FGX-nnn`.
- Nunca commitear.

## Después

Listar cada hallazgo como arreglado / omitido / necesita decisión, los archivos tocados, el
resultado de la suite y la verificación manual pendiente.
