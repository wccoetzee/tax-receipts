// Photo handling: rotate, "scan" clean-up, resize, and combine pages into one PDF.

export function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("That file could not be opened as a picture.")); };
    img.src = url;
  });
}

// Returns a canvas. rotate: 0, 90, 180 or 270. scan: grey + contrast stretch like a document scanner.
export function processImage(img, { rotate = 0, scan = true, maxEdge = 2200 } = {}) {
  const w0 = img.naturalWidth || img.width, h0 = img.naturalHeight || img.height;
  const scale = Math.min(1, maxEdge / Math.max(w0, h0));
  const w = Math.round(w0 * scale), h = Math.round(h0 * scale);
  const swap = rotate === 90 || rotate === 270;
  const c = document.createElement("canvas");
  c.width = swap ? h : w; c.height = swap ? w : h;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((rotate * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (scan) enhance(ctx, c.width, c.height);
  return c;
}

function enhance(ctx, w, h) {
  const im = ctx.getImageData(0, 0, w, h);
  const d = im.data;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0;
    d[i] = y; hist[y]++;
  }
  const total = w * h;
  let lo = 0, hi = 255, acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > total * 0.01) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc > total * 0.05) { hi = v; break; } }
  if (hi - lo < 40) { lo = Math.max(0, lo - 20); hi = Math.min(255, hi + 20); }
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
    lut[v] = Math.round(255 * Math.pow(t, 1.2)); // slight darkening of text
  }
  for (let i = 0; i < d.length; i += 4) { const y = lut[d[i]]; d[i] = d[i + 1] = d[i + 2] = y; }
  ctx.putImageData(im, 0, 0);
}

export function canvasToBlob(canvas, quality = 0.82) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

// Smaller copy for the AI (Claude reads images best at up to ~1568 px on the long edge).
export function aiBase64(canvas) {
  const max = 1568;
  const s = Math.min(1, max / Math.max(canvas.width, canvas.height));
  const c = document.createElement("canvas");
  c.width = Math.round(canvas.width * s); c.height = Math.round(canvas.height * s);
  c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85).split(",")[1];
}

// One PDF, one page per photo, each page sized to its photo.
export function makePdf(canvases) {
  const { jsPDF } = window.jspdf;
  let pdf = null;
  for (const c of canvases) {
    const wPt = 595; // A4 width in points
    const hPt = Math.round((c.height / c.width) * wPt);
    const orientation = hPt >= wPt ? "p" : "l";
    if (!pdf) pdf = new jsPDF({ unit: "pt", format: [wPt, hPt], orientation, compress: true });
    else pdf.addPage([wPt, hPt], orientation);
    pdf.addImage(c.toDataURL("image/jpeg", 0.8), "JPEG", 0, 0, wPt, hPt, undefined, "FAST");
  }
  return pdf.output("blob");
}
