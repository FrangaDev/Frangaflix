# Progreso: Movy con navegador primero

Sólo experimental/fgx-076-movy-navegador-primero, desde main 36e4e30.
No integrar ni publicar main sin un nuevo pedido explícito.

- Nuevo modo secuencial: navegador local primero, Pages sólo tras fallo/vacío/timeout.
- Firma HLS y reproductor existentes; sin cambios en Cloudflare, D1 ni dependencias.
- Laboratorio exporta vía de fuentes e indicador de respaldo para comparar órdenes.
- CI 40049479258 correcta: 366 pruebas en 74 archivos, formato, lint, build y validate.
- Preview desplegada: https://b6a3b0f2.frangaflix.pages.dev/, commit 8d7546f, PR #65.
- Main continúa en 36e4e30. Conectividad real desde la red del usuario aún sin verificar.

- FGX-077 prioriza Movy en Automático, sin adelantar otros por historial. Local hasta
  45 s, fase Movy hasta 90 s y alternativas con 60 s independientes.
- CI FGX-077 40052190518 correcta: 373 pruebas en 75 archivos, formato, lint, build
  y validate. Preview: https://cfcfaf49.frangaflix.pages.dev/, commit 7e585cc.
- Main permanece en 36e4e30. Falta comprobar el nuevo comportamiento desde la red del usuario.
