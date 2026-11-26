# Rifa El Paraguayito — verificación QR
Incluye panel de administración, generación de boletos con QR individual y verificación pública. La primera lectura de un boleto válido lo cambia a VERIFICADO; lecturas posteriores lo identifican como ya verificado.

## Configuración
1. En Cloudflare, crear una base D1 llamada `rifa-paraguayito-db`.
2. Copiar su Database ID y reemplazar `REEMPLAZAR_CON_EL_ID_DE_D1` en `wrangler.toml`.
3. En D1 > Console, ejecutar todo `schema.sql`.
4. En la configuración del Worker, agregar el secreto `ADMIN_PASSWORD` con una contraseña larga y privada.
5. Publicar el Worker usando `src/worker.js` y la carpeta `public` como assets, respetando `wrangler.toml`.

**Importante:** probar generación, impresión, escaneo y doble escaneo con boletos de prueba antes de usarlo en un sorteo real. Esta versión es inicial; usa una clave básica para el administrador y no incluye todavía usuarios individuales ni anulación desde la interfaz.
