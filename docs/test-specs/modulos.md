# Migración a módulos

Entrada: mismo catálogo, cuentas, D1, preferencias y progreso; salida: comportamiento existente
con dependencias explícitas y una sola entrada de Vite. No se cambia la disponibilidad de fuentes.

| ID      | Entrada                                    | Resultado esperado                                        | Estado    |
| ------- | ------------------------------------------ | --------------------------------------------------------- | --------- |
| MOD-R01 | Suite previa de 56 tests                   | Ninguna verificación de contratos se pierde               | en curso  |
| MOD-H01 | Dos navegadores con preferencias distintas | Instancias aisladas y claves anteriores                   | new       |
| MOD-N01 | Almacenamiento bloqueado                   | Inicializa y conserva valores en memoria                  | new       |
| MOD-H02 | Import directo del módulo de tiempos       | Misma transformación de cues                              | new       |
| MOD-R02 | CSS dividido e importado en orden          | Mismo contenido y cascada visual                          | pendiente |
| MOD-R03 | Imports entre features                     | Lint rechaza dependencias entre funcionalidades distintas | pendiente |
| MOD-R04 | Login y reproducción compilada             | Misma cookie, datos y controles en Pages local            | pendiente |
