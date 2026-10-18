# Migración a módulos

Entrada: mismo catálogo, cuentas, D1, preferencias y progreso; salida: comportamiento existente
con dependencias explícitas y una sola entrada de Vite. No se cambia la disponibilidad de fuentes.

| ID      | Entrada                                    | Resultado esperado                                        | Estado  |
| ------- | ------------------------------------------ | --------------------------------------------------------- | ------- |
| MOD-R01 | Suite previa de 56 tests                   | Ninguna verificación de contratos se pierde               | covered |
| MOD-H01 | Dos navegadores con preferencias distintas | Instancias aisladas y claves anteriores                   | new     |
| MOD-N01 | Almacenamiento bloqueado                   | Inicializa y conserva valores en memoria                  | new     |
| MOD-H02 | Import directo del módulo de tiempos       | Misma transformación de cues                              | covered |
| MOD-R02 | CSS dividido e importado en orden          | Mismo contenido y cascada visual                          | covered |
| MOD-R03 | Imports entre features                     | Lint rechaza dependencias entre funcionalidades distintas | covered |
| MOD-R04 | Login y reproducción compilada             | Misma cookie, datos y controles en Pages local            | covered |

Resultado: 58 pruebas/34 archivos; los 56 casos anteriores y las 895 aserciones heredadas
conservados. MOD-H02 está cubierto por features.test.js. Las dos pruebas nuevas de
module-isolation.test.js detectaron mutaciones de escritura y fallback; las tres mutaciones
(incluida la regla de imports) fueron detectadas y restauradas. CSS comparado por AST con 2ada3de:
misma secuencia de selectores/declaraciones/valores. MOD-R04 validado en Pages local con D1 aislada
y Chromium 1280/375 px; no equivale a despliegue remoto ni Cast físico.
