# Modo TV web

Implementado en `experimental/fgx-078-tv`, sobre la preview de Movy navegador primero. No integrado en main. El usuario aclaró que prefiere la misma web sin APK: el contenedor Android se retiró de la entrega.

Preview: https://a44c6452.frangaflix.pages.dev/?tv=1. Misma aplicación y funciones, entrada TV, guía de control, márgenes a distancia, foco aislado en paneles y pantalla completa, recuperación del foco y rangos con flechas. Activar desde el enlace guarda la preferencia.

`npm run check` con Node 22: 382 pruebas verdes, formato, lint, build y validate (0c0a8dc). CI 40067413199 y prueba TV 40067410298 verdes. Navegación Chromium en cuatro tamaños y capturas de TV/celular revisadas. Regresión adicional de pantalla completa incluida en la entrega. Pendiente reproducción y manejo en la Mi Box física. Ver FGX-078 y `docs/specs/modo-tv.md`.
