# Progreso: reestructuración

- FGX-006 implementada: plan unificado, contratos, CI de base y build de Pages protegido.
- Validación local con Node 22.23.3: 30 suites activas, build y validate correctos; prueba negativa del
  bloqueo del build y mutación del contrato de Cast detectadas.
- Las instrucciones del harness se reconcilian con las decisiones del usuario y el comportamiento
  actual, incluida la excepción de Bowler.
- La configuración de protección de main y la ejecución de Actions son externas al código y no se
  dan por comprobadas. Ver docs/specs/despliegue-y-validacion.md.
- FGX-001, FGX-002, FGX-003, FGX-004, FGX-007 y FGX-005 siguen pendientes, en ese orden.

Próxima tarea: FGX-001, limpieza de Netlify y los tres tests históricos, conservando sus casos vigentes.
Plan canónico: docs/reestructuracion.md.
