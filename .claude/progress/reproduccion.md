# Progreso: reproducción

FGX-010 está en curso: la búsqueda automática de fuentes ahora tiene un límite global de 60 s y
cancela la solicitud activa. Pruebas focalizadas, lint, build y validate están en verde; la suite
completa queda bloqueada por los siete casos preexistentes de `build-vite.test.js` en Windows y el
formato global por 211 archivos preexistentes. Falta resolver esos bloqueos antes de publicar.
