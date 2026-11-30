import { useState, useRef, useEffect, useCallback } from "react";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import SignaturePad from "./SignaturedPad";
import { addToOutbox, getOutbox, removeFromOutbox } from "./outbox";
import { endpointReady, sendViaEndpoint } from "./mailConfig";
import "./index.css";

// El logo vive en /public, así que se referencia por URL (respeta el base path).
const logoSioma = import.meta.env.BASE_URL + "logo-sioma.png";

const emptyAttendee = () => ({ nombre: "", cargo: "", firma: null });

function fmtFecha(v) {
  if (!v) return "";
  const [y, m, d] = v.split("-");
  return `${d}/${m}/${y}`;
}
function fmtHora(v) {
  if (!v) return "";
  let [h, min] = v.split(":").map(Number);
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${String(min).padStart(2, "0")} ${ampm}`;
}
function isValidEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || "").trim());
}

export default function ActaCapacitacion() {
  const actaRef = useRef(null);
  const [generating, setGenerating] = useState(false);

  // ---- Estado de conexión y cola de envío ----
  const [online, setOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true
  );
  const [email, setEmail] = useState("");
  const [outbox, setOutbox] = useState([]);
  const [flashMsg, setFlashMsg] = useState("");

  const [form, setForm] = useState({
    consecutivo: "",
    fecha: "",
    hora: "",
    lugar: "",
    capacitador: "",
    cargo: "",
    duracion: "",
  });

  const [topics, setTopics] = useState({
    sigma: false,
    nukak: false,
    appsioma: false,
    jaco: false,
    siomaweb: false,
  });

  const [desc, setDesc] = useState({
    sigma:
      "Ingreso a la interfaz, revisión de racimos por edad, lote y puyero, división de racimos, eliminar racimos repesados, consolidado, validación, cambio de edades en pantalla, conexión a red auxiliar de la báscula.",
    nukak:
      "Ingreso a la interfaz de la báscula, activación de embarques, validación, últimas bandejas, sistema de semaforización (peso correcto, bajo peso y sobrepeso).",
    appsioma:
      "Ingreso a la app, ingreso de información y explicación de los formularios, sincronización de datos.",
    jaco:
      "Registro de labores por medio de los tags, reinicio del jaco al perder GPS, uso del canguro o pechera, funcionamiento del equipo.",
    siomaweb:
      "Ingreso a la página por medio del usuario y contraseña, explicación de resumen por día y semana, explicación de análisis, asignación de jacos a operarios, mapa, inventarios, indicadores.",
  });

  const [motivo, setMotivo] = useState({
    instalacion: false,
    solicitud: false,
    campo: false,
  });

  const [attendees, setAttendees] = useState([
    emptyAttendee(),
    emptyAttendee(),
    emptyAttendee(),
  ]);

  const [capacitadorFirma, setCapacitadorFirma] = useState(null);

  // sigTarget: null | "capacitador" | number (índice de asistente)
  const [sigTarget, setSigTarget] = useState(null);

  const updateForm = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));
  const toggleTopic = (key) => () => setTopics((t) => ({ ...t, [key]: !t[key] }));
  const toggleMotivo = (key) => () => setMotivo((m) => ({ ...m, [key]: !m[key] }));
  const updateDesc = (key) => (e) => setDesc((d) => ({ ...d, [key]: e.target.value }));

  const updateAttendee = (i, field) => (e) => {
    setAttendees((prev) => {
      const copy = [...prev];
      copy[i] = { ...copy[i], [field]: e.target.value };
      return copy;
    });
  };
  const removeAttendee = (i) => setAttendees((prev) => prev.filter((_, idx) => idx !== i));
  const addAttendee = () => setAttendees((prev) => [...prev, emptyAttendee()]);

  const handleSignatureSave = (dataUrl) => {
    if (sigTarget === "capacitador") {
      setCapacitadorFirma(dataUrl);
    } else if (typeof sigTarget === "number") {
      setAttendees((prev) => {
        const copy = [...prev];
        copy[sigTarget] = { ...copy[sigTarget], firma: dataUrl };
        return copy;
      });
    }
    setSigTarget(null);
  };

  const getSigInitialValue = () => {
    if (sigTarget === "capacitador") return capacitadorFirma;
    if (typeof sigTarget === "number") return attendees[sigTarget]?.firma ?? null;
    return null;
  };

  const rowsToRender = Math.max(attendees.length, 8);

  // ---- Cola de envío ----
  const refreshOutbox = useCallback(async () => {
    try {
      setOutbox(await getOutbox());
    } catch (e) {
      console.error("No se pudo leer la cola:", e);
    }
  }, []);

  const flushOutbox = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return;
    if (!endpointReady()) return; // sin backend configurado no hay envío automático
    let list;
    try {
      list = await getOutbox();
    } catch {
      return;
    }
    let enviados = 0;
    for (const item of list) {
      try {
        await sendViaEndpoint(item);
        await removeFromOutbox(item.id);
        enviados++;
      } catch (e) {
        // Dejar en la cola para el próximo intento.
        console.warn("Envío pendiente, se reintentará:", e.message);
      }
    }
    await refreshOutbox();
    if (enviados > 0) {
      setFlashMsg(`${enviados} acta(s) enviada(s) por correo.`);
      setTimeout(() => setFlashMsg(""), 4000);
    }
  }, [refreshOutbox]);

  // Carga inicial + escucha de conexión.
  useEffect(() => {
    refreshOutbox();
    const goOnline = () => {
      setOnline(true);
      flushOutbox();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    if (navigator.onLine) flushOutbox();
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, [refreshOutbox, flushOutbox]);

  // ---- Generación del PDF ----
  const buildPdf = async () => {
    const canvas = await html2canvas(actaRef.current, {
      scale: 2,
      backgroundColor: "#ffffff",
      useCORS: true,
    });
    const imgData = canvas.toDataURL("image/png");
    const pdf = new jsPDF("p", "mm", "a4");
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imgW = pageWidth;
    const imgH = (canvas.height * imgW) / canvas.width;

    if (imgH <= pageHeight) {
      pdf.addImage(imgData, "PNG", 0, 0, imgW, imgH);
    } else {
      let heightLeft = imgH;
      let position = 0;
      pdf.addImage(imgData, "PNG", 0, position, imgW, imgH);
      heightLeft -= pageHeight;
      while (heightLeft > 0) {
        position = heightLeft - imgH;
        pdf.addPage();
        pdf.addImage(imgData, "PNG", 0, position, imgW, imgH);
        heightLeft -= pageHeight;
      }
    }
    return pdf;
  };

  const pdfFilename = () => {
    const name = form.consecutivo || "acta";
    return `Acta_Capacitacion_${name.replace(/\s+/g, "_")}.pdf`;
  };

  // Solo descargar el PDF (comportamiento original).
  const generatePdf = async () => {
    setGenerating(true);
    try {
      const pdf = await buildPdf();
      pdf.save(pdfFilename());
    } catch (err) {
      alert("Ocurrió un error generando el PDF: " + err.message);
      console.error(err);
    } finally {
      setGenerating(false);
    }
  };

  // Generar + guardar en la cola para enviar al correo (ahora o al reconectar).
  const generateAndQueue = async () => {
    if (!isValidEmail(email)) {
      alert("Escribe un correo destino válido antes de enviar.");
      return;
    }
    setGenerating(true);
    try {
      const pdf = await buildPdf();
      const filename = pdfFilename();
      pdf.save(filename); // guardar copia local también
      const item = {
        id:
          (crypto && crypto.randomUUID && crypto.randomUUID()) ||
          String(Date.now()) + Math.random(),
        email: email.trim(),
        filename,
        consecutivo: form.consecutivo || "",
        subject: `Acta de capacitación ${form.consecutivo || ""}`.trim(),
        createdAt: Date.now(),
        pdf: pdf.output("datauristring"),
      };
      await addToOutbox(item);
      await refreshOutbox();

      if (endpointReady() && navigator.onLine) {
        setFlashMsg("Acta en cola. Intentando enviar…");
        await flushOutbox();
      } else if (!endpointReady()) {
        setFlashMsg(
          "Acta guardada en la cola. Configura el backend o usa “Abrir borrador” para enviarla."
        );
        setTimeout(() => setFlashMsg(""), 6000);
      } else {
        setFlashMsg("Sin conexión: el acta se enviará sola cuando vuelva el internet.");
        setTimeout(() => setFlashMsg(""), 6000);
      }
    } catch (err) {
      alert("Ocurrió un error: " + err.message);
      console.error(err);
    } finally {
      setGenerating(false);
    }
  };

  // Respaldo sin backend: descarga el PDF y abre el borrador de correo.
  const openDraft = (item) => {
    const a = document.createElement("a");
    a.href = item.pdf;
    a.download = item.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    const subject = encodeURIComponent(item.subject || "Acta de capacitación");
    const body = encodeURIComponent(
      "Adjunto el acta de reunión y capacitación en PDF (se acaba de descargar; adjúntala a este correo)."
    );
    window.location.href = `mailto:${item.email}?subject=${subject}&body=${body}`;
  };

  const downloadItem = (item) => {
    const a = document.createElement("a");
    a.href = item.pdf;
    a.download = item.filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const deleteItem = async (item) => {
    if (!confirm(`¿Quitar de la cola el acta para ${item.email}?`)) return;
    await removeFromOutbox(item.id);
    await refreshOutbox();
  };

  return (
    <div className="app-root">
      <h1 className="app-title">Generador de Acta de Reunión y Capacitación</h1>
      <p className="app-sub">
        Llena los campos a la izquierda — la vista previa a la derecha se actualiza sola.
      </p>

      <div className={`net-banner ${online ? "on" : "off"}`}>
        <span className="net-dot" />
        {online ? "Con conexión" : "Sin conexión — puedes seguir trabajando; se guarda todo"}
        {outbox.length > 0 && (
          <span className="net-queue">· {outbox.length} en cola</span>
        )}
      </div>
      {flashMsg && <div className="flash-msg">{flashMsg}</div>}

      <div className="layout">
        {/* ============ FORM ============ */}
        <div className="panel">
          <h2>Datos generales</h2>
          <div className="row2">
            <div>
              <label>Consecutivo de acta y capacitación</label>
              <input type="text" value={form.consecutivo} onChange={updateForm("consecutivo")} placeholder="Ej: ACT-2026-045" />
            </div>
            <div>
              <label>Fecha</label>
              <input type="date" value={form.fecha} onChange={updateForm("fecha")} />
            </div>
          </div>
          <div className="row2">
            <div>
              <label>Lugar</label>
              <input type="text" value={form.lugar} onChange={updateForm("lugar")} placeholder="Ej: Finca La Esperanza" />
            </div>
            <div>
              <label>Hora de inicio</label>
              <input type="time" value={form.hora} onChange={updateForm("hora")} />
            </div>
          </div>

          <h2>Temas a capacitar</h2>
          {[
            ["sigma", "SIGMA"],
            ["nukak", "NUKAK"],
            ["appsioma", "APP SIOMA"],
            ["jaco", "JACO"],
            ["siomaweb", "SIOMA WEB"],
          ].map(([key, label]) => (
            <div key={key}>
              <div className="topic-line">
                <input type="checkbox" checked={topics[key]} onChange={toggleTopic(key)} />
                <span>{label}</span>
              </div>
              <textarea value={desc[key]} onChange={updateDesc(key)} placeholder={`Descripción de temas ${label}`} />
            </div>
          ))}

          <h2>Capacitador</h2>
          <label>Nombre del capacitador</label>
          <input type="text" value={form.capacitador} onChange={updateForm("capacitador")} placeholder="Nombre completo" />
          <label>Cargo</label>
          <input type="text" value={form.cargo} onChange={updateForm("cargo")} placeholder="Cargo" />

          <div className="sign-block">
            {capacitadorFirma && <img className="sign-thumb-lg" src={capacitadorFirma} alt="firma capacitador" />}
            <button type="button" className={`sign-btn ${capacitadorFirma ? "has-sign" : ""}`} onClick={() => setSigTarget("capacitador")}>
              {capacitadorFirma ? "Editar firma del capacitador" : "Firmar como capacitador"}
            </button>
          </div>

          <h2>Duración y motivo</h2>
          <label>Duración de la reunión y/o capacitación</label>
          <input type="text" value={form.duracion} onChange={updateForm("duracion")} placeholder="Ej: 2 horas" />
          <label style={{ marginTop: 10 }}>Motivo de la capacitación</label>
          {[
            ["instalacion", "Instalación"],
            ["solicitud", "Solicitud de capacitación"],
            ["campo", "Capacitación en campo"],
          ].map(([key, label]) => (
            <div className="motivo-check" key={key}>
              <input type="checkbox" checked={motivo[key]} onChange={toggleMotivo(key)} />
              <span>{label}</span>
            </div>
          ))}

          <h2>Asistentes</h2>
          {attendees.map((a, i) => (
            <div className="att-row" key={i}>
              <input type="text" placeholder="Nombre" value={a.nombre} onChange={updateAttendee(i, "nombre")} />
              <input type="text" placeholder="Cargo" value={a.cargo} onChange={updateAttendee(i, "cargo")} />
              {a.firma && <img className="sign-thumb" src={a.firma} alt="firma" />}
              <button type="button" className={`sign-btn ${a.firma ? "has-sign" : ""}`} onClick={() => setSigTarget(i)}>
                {a.firma ? "Editar firma" : "Firmar"}
              </button>
              <button type="button" className="del-btn" onClick={() => removeAttendee(i)}>
                ×
              </button>
            </div>
          ))}
          <button type="button" id="addAttendee" onClick={addAttendee}>
            + Agregar asistente
          </button>

          <h2>Envío por correo</h2>
          <label>Correo del destinatario</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="destinatario@correo.com"
            inputMode="email"
            autoComplete="email"
          />
          <p className="hint-small">
            El acta se guarda en la cola y, al haber internet, se envía sola a este correo.
          </p>

          <button type="button" id="genPdfBtn" disabled={generating} onClick={generateAndQueue}>
            {generating ? "Procesando…" : "Generar y enviar al correo"}
          </button>
          <button type="button" id="downloadOnlyBtn" disabled={generating} onClick={generatePdf}>
            Solo descargar PDF
          </button>

          {/* ---- Cola de pendientes ---- */}
          {outbox.length > 0 && (
            <div className="outbox">
              <h2>Pendientes por enviar ({outbox.length})</h2>
              {outbox.map((item) => (
                <div className="outbox-item" key={item.id}>
                  <div className="outbox-info">
                    <strong>{item.consecutivo || "Acta"}</strong>
                    <span>{item.email}</span>
                    <span className="outbox-date">
                      {new Date(item.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="outbox-actions">
                    {endpointReady() ? (
                      <button type="button" className="ob-btn" onClick={flushOutbox}>
                        Reintentar envío
                      </button>
                    ) : (
                      <button type="button" className="ob-btn" onClick={() => openDraft(item)}>
                        Abrir borrador
                      </button>
                    )}
                    <button type="button" className="ob-btn ghost" onClick={() => downloadItem(item)}>
                      Descargar
                    </button>
                    <button type="button" className="ob-btn del" onClick={() => deleteItem(item)}>
                      Quitar
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ============ PREVIEW ============ */}
        <div className="preview-wrap">
          <p className="mobile-hint">Desliza hacia los lados para ver el acta completa ↔</p>
          <div className="acta-scroll">
          <div id="acta" ref={actaRef}>
            <div className="band-top" />
            <div className="brand-row">
              <img className="brand-logo" src={logoSioma} alt="SIOMA" crossOrigin="anonymous" />
            </div>

            <table className="acta-table">
              <tbody>
                <tr>
                  <td colSpan={4} className="title-bar">
                    ACTA DE REUNION Y CAPACITACION
                  </td>
                </tr>
                <tr>
                  <td style={{ width: "22%" }} className="field-label">
                    CONSECUTIVO DE ACTA Y
                    <br />
                    CAPACITACION
                  </td>
                  <td style={{ width: "16%" }} className="field-value">{form.consecutivo || " "}</td>
                  <td style={{ width: "12%" }} className="field-label">FECHA</td>
                  <td style={{ width: "20%" }} className="field-value">{fmtFecha(form.fecha) || " "}</td>
                </tr>
                <tr>
                  <td className="field-label" colSpan={2}>&nbsp;</td>
                  <td className="field-label">HORA DE INICIO</td>
                  <td className="field-value">{fmtHora(form.hora) || " "}</td>
                </tr>
                <tr>
                  <td className="field-label" colSpan={2}>&nbsp;</td>
                  <td className="field-label">LUGAR</td>
                  <td className="field-value">{form.lugar || " "}</td>
                </tr>

                <tr>
                  <td className="section-header" colSpan={2}>TEMAS A CAPACITAR</td>
                  <td className="section-header" colSpan={2}>DESCRIPCION DE TEMAS A CAPACITAR</td>
                </tr>

                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell">SIGMA <span className="box">{topics.sigma ? "✓" : ""}</span></div>
                  </td>
                  <td className="red-bar" colSpan={2}>SIGMA</td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell">NUKAK <span className="box">{topics.nukak ? "✓" : ""}</span></div>
                  </td>
                  <td colSpan={2}>{desc.sigma}</td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell">APP SIOMA <span className="box">{topics.appsioma ? "✓" : ""}</span></div>
                  </td>
                  <td className="red-bar" colSpan={2}>NUKAK</td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell">JACO <span className="box">{topics.jaco ? "✓" : ""}</span></div>
                  </td>
                  <td colSpan={2}>{desc.nukak}</td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell">SIOMA WEB <span className="box">{topics.siomaweb ? "✓" : ""}</span></div>
                  </td>
                  <td className="field-label" colSpan={2}>&nbsp;</td>
                </tr>

                <tr>
                  <td className="field-label" colSpan={2}>CAPACITADOR</td>
                  <td className="section-header red-bar" colSpan={2}>APP SIOMA</td>
                </tr>
                <tr>
                  <td className="field-value" colSpan={2}>{form.capacitador || " "}</td>
                  <td colSpan={2}>{desc.appsioma}</td>
                </tr>
                <tr>
                  <td className="field-label" colSpan={2}>CARGO</td>
                  <td className="field-label" colSpan={2}>&nbsp;</td>
                </tr>
                <tr>
                  <td className="field-value" colSpan={2}>{form.cargo || " "}</td>
                  <td className="section-header red-bar" colSpan={2}>JACO</td>
                </tr>

                <tr>
                  <td className="field-label" colSpan={2}>DURACION DE LA REUNION Y/O CAPACITACION</td>
                  <td colSpan={2}>{desc.jaco}</td>
                </tr>
                <tr>
                  <td className="field-value" colSpan={2}>{form.duracion || " "}</td>
                  <td className="field-label" colSpan={2}>&nbsp;</td>
                </tr>
                <tr>
                  <td className="field-label" colSpan={2}>MOTIVO DE LA CAPACITACION</td>
                  <td className="section-header red-bar" colSpan={2}>SIOMA WEB</td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell" style={{ fontWeight: 600 }}>
                      INSTALACION <span className="box">{motivo.instalacion ? "✓" : ""}</span>
                    </div>
                  </td>
                  <td rowSpan={3} colSpan={2}>{desc.siomaweb}</td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell" style={{ fontWeight: 600 }}>
                      SOLICITUD DE CAPACITACION <span className="box">{motivo.solicitud ? "✓" : ""}</span>
                    </div>
                  </td>
                </tr>
                <tr>
                  <td colSpan={2}>
                    <div className="chk-cell" style={{ fontWeight: 600 }}>
                      CAPACITACION EN CAMPO <span className="box">{motivo.campo ? "✓" : ""}</span>
                    </div>
                  </td>
                </tr>

                <tr>
                  <td className="section-header" colSpan={4}>ASISTENTES</td>
                </tr>
              </tbody>
            </table>

            <table className="acta-table att-table">
              <thead>
                <tr>
                  <th style={{ width: "38%" }}>NOMBRE</th>
                  <th style={{ width: "30%" }}>CARGO</th>
                  <th style={{ width: "32%" }}>FIRMA</th>
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: rowsToRender }).map((_, i) => {
                  const a = attendees[i] || emptyAttendee();
                  return (
                    <tr key={i}>
                      <td>{a.nombre || " "}</td>
                      <td>{a.cargo || " "}</td>
                      <td style={{ textAlign: "center" }}>
                        {a.firma ? <img src={a.firma} style={{ height: 22, maxWidth: "95%" }} alt="" /> : " "}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            <div className="sign-row">
              <div className="sign-col">
                <div className="sign-img-slot">
                  {capacitadorFirma && <img src={capacitadorFirma} alt="" />}
                </div>
                <div className="sign-line">FIRMA DEL CAPACITADOR</div>
              </div>
            </div>
            <div className="band-bottom" />
          </div>
          </div>
        </div>
      </div>

      <SignaturePad
        open={sigTarget !== null}
        initialValue={getSigInitialValue()}
        title={sigTarget === "capacitador" ? "Firma del capacitador" : "Firma del asistente"}
        onSave={handleSignatureSave}
        onCancel={() => setSigTarget(null)}
      />
    </div>
  );
}
