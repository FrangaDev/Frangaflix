# Progreso: reproducción

FGX-020: recuperación de Miner/Valkyrie/Barbarian desde Pages, para no depender del extractor
externo del navegador cuando la API no devuelve fuentes.

- Protocolos compartidos sin DOM en src/shared; servidor con orígenes/rutas fijos, límites de
  respuesta de 2 MB, cancelación y techo de 18 s. API y extracción se cubren a los 800 ms.
- El navegador espera esa resolución por el mismo origen; conserva extracción externa como
  último respaldo. Las fuentes reciben el pase de video de la sesión mediante streamPayload.
- Prueba local con servicios reales y sesión sintética: ocho fuentes de Miner, ocho signedUrl,
  respuesta en 1,659 s. No se descargó video ni se probaron credenciales reales.
- La sesión y el catálogo del usuario funcionan; sus fallos de video en FrameXTV no identifican
  por sí solos la causa de la red laboral. No se inspeccionó ese navegador.
- FGX-019 sigue vigente: mejora de calidad, alternativas incrementales, recuperación de proveedores
  y plazos de reproducción ligados a progreso real.

Validación: Node 22, check completo en verde, 176 pruebas/43 archivos y seis mutaciones
controladas detectadas y restauradas. Integración y despliegue se registran en el PR de FGX-020. La reproducción en la red del usuario
requiere confirmación posterior al despliegue; no se da por acreditada desde la suite local.
