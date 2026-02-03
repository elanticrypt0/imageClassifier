# Clasificador de Imágenes con Bun

Este proyecto es una migración a **TypeScript (Bun)** de un clasificador de imágenes basado en calidad visual. Utiliza `sharp` y `opencv-js` para analizar métricas como resolución, nitidez, ruido y artefactos de compresión.

## Instalación

Asegúrate de tener [Bun](https://bun.sh) instalado.

```bash
# Instalar dependencias
bun install
```

## Uso

El script principal se encuentra en `src/index.ts`.

### Comando Básico
Mueve las imágenes de `input_dir` a carpetas clasificadas (Super, High, Medium, Lower).

```bash
bun run start ./ruta/a/mis/imagenes
```

### Opciones Comunes

- **Simulacro (No mover nada):**
  Muestra qué haría sin tocar los archivos.
  ```bash
  bun run start ./imagenes --dry-run
  ```

- **Copiar en lugar de Mover:**
  ```bash
  bun run start ./imagenes --mode copy
  ```

- **Procesamiento Paralelo:**
  Usa más hilos para acelerar el proceso (ej. 4 workers).
  ```bash
  bun run start ./imagenes --workers 4
  ```

- **Perfil de Imagen:**
  Ajusta los pesos de calificación según el tipo de imagen (`photo`, `graphic`, `document`, `auto`).
  ```bash
  bun src/index.ts ./imagenes --profile graphic
  ```

## Estructura para Modificación

Si deseas modificar la lógica del proyecto:

- **src/metrics.ts**: Contiene toda la lógica de visión por computadora (Cálculo de FFT, Laplaciano, detección de ruido, etc.).
- **src/classifier.ts**: Define los umbrales de calidad (`QualityThresholds`) y los pesos para cada perfil (`ImageProfileWeights`). Aquí puedes ajustar qué tan estricto es el clasificador.
- **src/worker.ts**: Código que ejecuta cada hilo de trabajo ("worker") para procesar una imagen individual.
- **src/orchestrator.ts**: Gestiona la cola de trabajo y los múltiples procesos paralelos.
