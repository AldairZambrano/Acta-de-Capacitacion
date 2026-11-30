/* Configuración del envío de correo.
 * ---------------------------------------------------------------------------
 * ¿Por qué un endpoint y no "enviar desde el navegador"?
 * Una app de puro frontend NO puede enviar correos con un PDF adjunto por sí
 * sola. Se necesita un backend que reciba el PDF y lo envíe. Aquí solo pones
 * la URL de ese backend (por ejemplo, un endpoint del API de Sioma).
 *
 * Mientras ENDPOINT_URL esté vacío:
 *   - La app guarda las actas en la cola (pendientes) con su correo destino.
 *   - El envío automático queda DESACTIVADO.
 *   - Puedes usar el botón "Abrir borrador de correo" (respaldo): descarga el
 *     PDF y abre tu app de correo con el destinatario puesto, para adjuntar y
 *     enviar a mano. Esto funciona sin backend y sin cuentas.
 *
 * Cuando pongas una ENDPOINT_URL válida:
 *   - Al haber internet, la app envía sola las actas pendientes a ese endpoint
 *     y las quita de la cola cuando responde OK (código 2xx).
 *
 * El endpoint debe aceptar un POST con JSON:
 *   {
 *     "to": "destinatario@correo.com",
 *     "subject": "Acta de capacitación ...",
 *     "filename": "Acta_Capacitacion_xxx.pdf",
 *     "pdfBase64": "JVBERi0xLjQ...",   // PDF en base64 (sin el prefijo data:)
 *     "consecutivo": "ACT-2026-045"
 *   }
 * y responder 200 cuando el correo se haya enviado.
 * ---------------------------------------------------------------------------
 */
export const ENDPOINT_URL = ""; // <-- pega aquí la URL de tu backend de envío

// Opcional: cabeceras extra (por ejemplo un token de autenticación del API).
export const ENDPOINT_HEADERS = {
  // "Authorization": "Bearer TU_TOKEN",
};

export const endpointReady = () => Boolean(ENDPOINT_URL && ENDPOINT_URL.trim());

/** Envía un item de la cola al backend. Lanza error si no responde OK. */
export async function sendViaEndpoint(item) {
  // item.pdf viene como "data:application/pdf;base64,JVBER..."; separamos el base64.
  const base64 = String(item.pdf || "").split(",")[1] || "";
  const res = await fetch(ENDPOINT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...ENDPOINT_HEADERS },
    body: JSON.stringify({
      to: item.email,
      subject: item.subject || `Acta de capacitación ${item.consecutivo || ""}`.trim(),
      filename: item.filename,
      pdfBase64: base64,
      consecutivo: item.consecutivo || "",
    }),
  });
  if (!res.ok) throw new Error(`El backend respondió ${res.status}`);
  return true;
}
