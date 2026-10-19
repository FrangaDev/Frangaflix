# Progreso: reproducción

FGX-013, FGX-015 y FGX-016 están implementadas en `fgx-016-mejoras-reproductor`.

- Automático consulta hasta tres proveedores en paralelo, con API de Pages primero y extractor
  alternativo a los 800 ms; conserva alternativas tardías y corta toda consulta a los 60 s.
- La prioridad local conserva únicamente resultados agregados de proveedores y fuentes. La demora
  de una consulta con fuentes sólo desempata el orden; no guarda URLs ni sustituye éxitos, fallos
  o alternativas.
- `npm test`: 143 pruebas en 41 archivos, verde el 18/10/2026.

Pendiente externo: comprobar desde la red del usuario una película y un episodio, con tiempos,
antes de integrar FGX-016. La disponibilidad real de proveedores y Cast físico no se acredita
desde la suite local.
