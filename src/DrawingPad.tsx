import { useEffect, useRef, useState } from "react";

const MAX_FILE_BYTES = 12 * 1024 * 1024;
const ACCEPTED_TYPES = ["image/png", "image/jpeg", "image/webp"];

export function DrawingPad({ value, onChange, disabled }: {
  value?: string | null;
  onChange: (dataUrl: string | null) => void;
  disabled?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const drawing = useRef(false);
  const lastPoint = useRef<[number, number] | null>(null);
  const [error, setError] = useState("");

  const context = () => canvasRef.current?.getContext("2d") ?? null;

  const clearCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = canvas.width;
  };

  const paintImage = (dataUrl: string) => {
    const canvas = canvasRef.current;
    const ctx = context();
    if (!canvas || !ctx) return;
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(canvas.width / image.width, canvas.height / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(image, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    };
    image.src = dataUrl;
  };

  useEffect(() => {
    if (!value) clearCanvas();
    else paintImage(value);
  }, [value]);

  const point = (event: React.PointerEvent<HTMLCanvasElement>): [number, number] => {
    const canvas = event.currentTarget;
    const bounds = canvas.getBoundingClientRect();
    return [
      (event.clientX - bounds.left) * canvas.width / bounds.width,
      (event.clientY - bounds.top) * canvas.height / bounds.height,
    ];
  };

  const emit = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try { onChange(canvas.toDataURL("image/png")); }
    catch { setError("The drawing could not be saved. Try again."); }
  };

  const start = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled || event.button !== 0) return;
    const ctx = context();
    if (!ctx) return;
    drawing.current = true;
    lastPoint.current = point(event);
    event.currentTarget.setPointerCapture(event.pointerId);
    ctx.strokeStyle = "#151515";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    const [x, y] = lastPoint.current;
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fillStyle = "#151515";
    ctx.fill();
  };

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || disabled) return;
    const ctx = context();
    const from = lastPoint.current;
    if (!ctx || !from) return;
    const to = point(event);
    ctx.beginPath();
    ctx.moveTo(from[0], from[1]);
    ctx.lineTo(to[0], to[1]);
    ctx.stroke();
    lastPoint.current = to;
  };

  const end = () => {
    if (!drawing.current) return;
    drawing.current = false;
    lastPoint.current = null;
    emit();
  };

  const clear = () => {
    if (disabled) return;
    clearCanvas();
    setError("");
    onChange(null);
  };

  const upload = async (file?: File) => {
    if (!file) return;
    setError("");
    if (!ACCEPTED_TYPES.includes(file.type)) {
      setError("Choose a PNG, JPEG or WebP image.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Use an image smaller than 12 MB.");
      return;
    }
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Read failed"));
        reader.onerror = () => reject(new Error("Read failed"));
        reader.readAsDataURL(file);
      });
      paintImage(dataUrl);
      onChange(dataUrl);
    } catch {
      setError("That image could not be read. Try another file.");
    }
  };

  return <div className="drawing-pad">
    <div className="drawing-pad-toolbar">
      <span>Draw your answer</span>
      <div className="drawing-pad-actions">
        <button type="button" className="link small" disabled={disabled} onClick={() => uploadRef.current?.click()}>
          Upload paper drawing
        </button>
        <button type="button" className="link small" disabled={disabled} onClick={clear}>Clear drawing</button>
      </div>
    </div>
    <canvas
      ref={canvasRef}
      className="drawing-pad-canvas"
      width={900}
      height={500}
      aria-label="Drawing answer canvas"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
    />
    <input
      ref={uploadRef}
      className="drawing-pad-upload"
      type="file"
      accept="image/png,image/jpeg,image/webp"
      aria-label="Upload drawing image"
      disabled={disabled}
      onChange={event => {
        void upload(event.target.files?.[0]);
        event.target.value = "";
      }}
    />
    <p className="drawing-pad-hint">Draw with a mouse, touchscreen or stylus, or upload a photo of work done on paper.</p>
    {error && <p className="drawing-pad-error" role="alert">{error}</p>}
  </div>;
}
