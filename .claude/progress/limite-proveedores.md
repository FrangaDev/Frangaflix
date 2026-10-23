# Progreso: límite de consultas de proveedores

FGX-070 implementada en `fgx-070-validacion-proveedores`, PR #62.

- Clave temporal con reintento único, espera Retry-After acotada y cancelación;
  compartida por Movy/Miner/Valkyrie. Sin cambios de D1 ni requests por segmento.
- Diagnóstico propio del respaldo y código específico para límite persistente.
- GitHub Actions con Node 22.23.3: check completo, 338 pruebas en 70 archivos,
  formato, lint, build y validate correctos; formato incorporado a la rama.
- Prueba externa 40023163976 para película 1083381: 23 fuentes y tres segundos
  decodificados de Miami con FFmpeg. Sin video guardado ni enlaces en registros.
- No acredita reproducción completa, audio audible ni navegador del usuario.
  Un límite persistente del proveedor sigue siendo externo al código.
- Publicación en revisión; evidencias detalladas en `docs/tasks/FGX-070.md`.
