import { useRef, useEffect, useState } from "react";

/**
 * Modal con lienzo para dibujar una firma (mouse o touch).
 * Props:
 *  - open: boolean
 *  - initialValue: dataURL existente (para editar) o null
 *  - title: texto del encabezado del modal
 *  - onSave: (dataUrl) => void
 *  - onCancel: () => void
 */
export default function SignaturePad({ open, initialValue, title, onSave, onCancel }) {
  const canvasRef = useRef(null);
  const ctxRef = useRef(null);
  const drawing = useRef(false);
  const lastPt = useRef(null);
  const [isEmpty, setIsEmpty] = useState(true);

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * 2;
    canvas.height = rect.height * 2;
    const ctx = canvas.getContext("2d");
    ctx.scale(2, 2);
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#1c1c1c";
    ctxRef.current = ctx;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setIsEmpty(true);

    if (initialValue) {
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0, canvas.width / 2, canvas.height / 2);
        setIsEmpty(false);
      };
      img.src = initialValue;
    }
  }, [open, initialValue]);

  if (!open) return null;

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect();
    const p = e.touches ? e.touches[0] : e;
    return { x: p.clientX - rect.left, y: p.clientY - rect.top };
  };

  const start = (e) => {
    drawing.current = true;
    lastPt.current = getPos(e);
    e.preventDefault();
  };
  const move = (e) => {
    if (!drawing.current) return;
    const pt = getPos(e);
    const ctx = ctxRef.current;
    ctx.beginPath();
    ctx.moveTo(lastPt.current.x, lastPt.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPt.current = pt;
    setIsEmpty(false);
    e.preventDefault();
  };
  const end = () => {
    drawing.current = false;
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    ctxRef.current.clearRect(0, 0, canvas.width, canvas.height);
    setIsEmpty(true);
  };

  const handleSave = () => {
    if (isEmpty) {
      onCancel();
      return;
    }
    onSave(canvasRef.current.toDataURL("image/png"));
  };

  return (
    <div style={styles.overlay}>
      <div style={styles.modal}>
        <h3 style={styles.title}>{title}</h3>
        <canvas
          ref={canvasRef}
          style={styles.canvas}
          onMouseDown={start}
          onMouseMove={move}
          onMouseUp={end}
          onMouseLeave={end}
          onTouchStart={start}
          onTouchMove={move}
          onTouchEnd={end}
        />
        <div style={styles.actions}>
          <button type="button" style={styles.btnGray} onClick={handleClear}>
            Borrar
          </button>
          <button type="button" style={styles.btnGray} onClick={onCancel}>
            Cancelar
          </button>
          <button type="button" style={styles.btnRed} onClick={handleSave}>
            Guardar firma
          </button>
        </div>
      </div>
    </div>
  );
}

const styles = {
  overlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,.55)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 999,
  },
  modal: {
    background: "#fff",
    borderRadius: 10,
    padding: 18,
    width: 420,
    maxWidth: "92vw",
    boxShadow: "0 8px 30px rgba(0,0,0,.3)",
  },
  title: { margin: "0 0 10px", fontSize: 15, color: "#1c1c1c" },
  canvas: {
    width: "100%",
    height: 200,
    border: "1.5px dashed #999",
    borderRadius: 6,
    touchAction: "none",
    background: "#fdfdfd",
    cursor: "crosshair",
  },
  actions: { display: "flex", justifyContent: "space-between", marginTop: 12, gap: 8 },
  btnGray: {
    flex: 1,
    padding: 9,
    borderRadius: 6,
    border: "none",
    fontSize: 13,
    cursor: "pointer",
    fontWeight: 600,
    background: "#eee",
    color: "#333",
  },
  btnRed: {
    flex: 1,
    padding: 9,
    borderRadius: 6,
    border: "none",
    fontSize: 13,
    cursor: "pointer",
    fontWeight: 600,
    background: "#c1272d",
    color: "#fff",
  },
};