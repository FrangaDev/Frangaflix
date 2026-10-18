---
paths:
  - 'web/**'
  - 'src/client/**'
  - 'public/**'
---

# Frontend

## UI

- Textos de la interfaz en español rioplatense (voseo), como el resto de la app.
- Modo oscuro siempre. Colores y tamaños como variables CSS, no valores sueltos repetidos.
- Legible en celular: probar a 375 px de ancho, sin scroll horizontal y con objetivos táctiles
  cómodos.
- Modo TV: todo control nuevo es alcanzable con las flechas, tiene foco visible y responde a
  OK/Enter; Atrás cierra primero lo último que se abrió.
- Cada request tiene estado de carga, vacío y error visibles.

## DOM

- Texto externo (proveedores, subtítulos, usuario) con `textContent`, o `esc()` antes de
  `innerHTML`. Nunca interpolar sin escapar.
- Buscar elementos por `id` una sola vez cuando se usan repetidamente.
- Escuchas de eventos que viven menos que la página se quitan (o usan `AbortController`).

## Reproductor

- Probar todas las fuentes: no agregar comprobaciones previas que descarten una fuente por idioma
  u otro criterio (`AGENTS.md`). El idioma solo ordena, excepto Bowler: solo inglés/español identificados, por pedido del
  usuario. No quitar ese filtro. Ver `docs/specs/fuentes.md`.
- Cambiar de fuente conserva el minuto.
- hls.js se usa desde `vendor/`; actualizarlo es una tarea propia.

## Estado

- Preferencias del reproductor: locales al navegador. Lista, vistos y progreso: sincronizados con
  la cuenta cuando hay sesión.
- Toda lectura de `localStorage` va en `try/catch` con un valor por defecto: puede no estar
  disponible.
- Después de `FGX-005`: el estado compartido vive en `core/store.js`; una feature no lee el estado
  interno de otra.

## CSS

- Después de `FGX-005`: un archivo por feature en `styles/`. Hasta entonces, cambios en
  `web/style.css` agrupados por sección.
