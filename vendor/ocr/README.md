# Reconocimiento local (sin CDN)

Distribuciones originales de npm, cargadas solo desde este mismo sitio:
- tesseract.js 6.0.1 (dist/tesseract.min.js, dist/worker.min.js, licencias adjuntas).
- tesseract.js-core 6.0.0 (tesseract-core-lstm.wasm.js, con WASM integrado; licencia Apache-2.0 adjunta).
- @tesseract.js-data/spa 1.0.0 (4.0.0_best_int/spa.traineddata.gz; modelo Tesseract de idioma español, Apache-2.0).

La página no envía las imágenes ni el resultado de OCR a ningún servidor. El worker carga los tres recursos locales; el reconocimiento es en memoria.
