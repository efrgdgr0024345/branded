const stage = document.querySelector("#stage");
const video = document.querySelector("#video");
const ring = document.querySelector("#ring");
const blockedEl = document.querySelector("#blocked");
const noteEl = document.querySelector("#note");
const pinEl = document.querySelector("#pin");
const fileEl = document.querySelector("#file");

let brands = [];
let brandById = {};
let live = false;
let busy = false;
let lock = null;
let noteTimer = 0;

function money(amount) {
  const abs = Math.abs(amount);
  if (abs < 1) return Math.round(amount * 100) + "¢";
  return amount.toLocaleString("en-AU", {
    style: "currency",
    currency: "AUD",
    minimumFractionDigits: abs >= 100 ? 0 : 2,
    maximumFractionDigits: abs >= 100 ? 0 : 2,
  });
}

function share(brand) {
  if (!brand || brand.income <= 0) return 0;
  return brand.tax / brand.income;
}

function kept(brand, price) {
  return Math.max(0, price) * share(brand);
}

function setNote(text) {
  window.clearTimeout(noteTimer);
  noteEl.hidden = !text;
  noteEl.textContent = text || "";
  if (text) noteTimer = window.setTimeout(() => setNote(""), 5000);
}

function place(x, y) {
  const cw = stage.clientWidth;
  const ch = stage.clientHeight;
  let px = x * cw;
  let py = y * ch;
  if (live && video.videoWidth > 0) {
    const scale = Math.max(cw / video.videoWidth, ch / video.videoHeight);
    const dw = video.videoWidth * scale;
    const dh = video.videoHeight * scale;
    px = (cw - dw) / 2 + x * dw;
    py = (ch - dh) / 2 + y * dh;
  }
  const left = Math.min(cw - 120, Math.max(120, px));
  const top = Math.min(ch - 24, Math.max(24, py));
  return { x: left, y: top, above: top > 220 };
}

function draw() {
  ring.hidden = Boolean(lock);
  ring.classList.toggle("busy", busy);
  blockedEl.hidden = live || Boolean(lock);
  if (!lock) {
    pinEl.hidden = true;
    pinEl.innerHTML = "";
    return;
  }
  const pin = place(lock.x, lock.y);
  const stem = '<div class="stem"><i></i><b></b></div>';
  pinEl.hidden = false;
  pinEl.style.left = pin.x + "px";
  pinEl.style.top = pin.y + "px";
  pinEl.style.transform = pin.above
    ? "translate(-50%, calc(-100% - 14px))"
    : "translate(-50%, 14px)";
  pinEl.innerHTML =
    (pin.above ? "" : stem) +
    '<article class="card">' +
    '<div class="card-top"><div><h2>' +
    escapeHtml(lock.brand.name) +
    '</h2><p class="item">' +
    escapeHtml(lock.item) +
    '</p></div><button class="x" type="button" data-act="close" aria-label="Dismiss">×</button></div>' +
    '<p class="price">' +
    money(lock.price) +
    '</p><p class="fine">' +
    (lock.priceSeen ? "On the tag" : "Typical ticket") +
    '</p><div class="nudge"><button type="button" data-act="down" aria-label="Lower price">−</button>' +
    '<button type="button" data-act="up" aria-label="Raise price">+</button></div>' +
    '<p class="tax">' +
    money(kept(lock.brand, lock.price)) +
    '</p><p class="tax-fine">stays as company tax · ' +
    (share(lock.brand) * 100).toFixed(1) +
    "%</p></article>" +
    (pin.above ? stem : "");
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case "&":
        return "\u0026amp;";
      case "<":
        return "\u0026lt;";
      case ">":
        return "\u0026gt;";
      case '"':
        return "\u0026quot;";
      default:
        return "\u0026#39;";
    }
  });
}

function nudge(dir) {
  if (!lock) return;
  const step = lock.price >= 500 ? 100 : lock.price >= 40 ? 5 : 0.5;
  lock.price = Math.max(0.5, Math.round((lock.price + dir * step) * 100) / 100);
  lock.priceSeen = false;
  draw();
}

async function readBlob(blob) {
  busy = true;
  lock = null;
  setNote("");
  draw();
  try {
    const image = await blobToDataUrl(blob);
    const res = await fetch("scan.php", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image }),
    });
    const result = await res.json();
    if (result.ref) ref = result.ref;
    report("scan-result", {
      ok: Boolean(result.ok),
      error: result.error || "",
      brandId: result.hit && result.hit.brandId,
      ref: result.ref || ref,
    });
    if (!result.ok) {
      setNote((result.error || "Could not read that.") + (result.ref ? " · " + result.ref : ""));
      return;
    }
    const hit = result.hit;
    if (!hit || !hit.brandId || !brandById[hit.brandId]) return;
    const seen = Boolean(hit.priceSeen) && typeof hit.priceAud === "number";
    lock = {
      brand: brandById[hit.brandId],
      item: hit.item || "this sale",
      price: seen ? hit.priceAud : brandById[hit.brandId].price,
      priceSeen: seen,
      x: typeof hit.x === "number" ? hit.x : 0.5,
      y: typeof hit.y === "number" ? hit.y : 0.45,
    };
  } catch (err) {
    report("scan-throw", { message: err instanceof Error ? err.message : String(err) });
    setNote(err instanceof Error ? err.message : "Could not read that.");
  } finally {
    busy = false;
    draw();
  }
}

async function readLive() {
  if (!live || !video.videoWidth) {
    fileEl.click();
    return;
  }
  const scale = Math.min(1, 960 / video.videoWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.72));
  if (!blob) {
    setNote("Could not grab the frame.");
    return;
  }
  await readBlob(blob);
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read the photo."));
    reader.readAsDataURL(blob);
  });
}

const reel = new URLSearchParams(location.search).get("reel") === "1";
const reelTags = [
  { title: "WOOLWORTHS", item: "2L milk", price: "$3.30", box: [0.52, 0.12, 0.94, 0.55] },
  { title: "NIKE", item: "running shoe", price: "$180", box: [0.08, 0.42, 0.46, 0.9] },
  { title: "ROLEX", item: "steel sports watch", price: "$14,500", box: [0.28, 0.08, 0.86, 0.52] },
  { title: "COLES", item: "sourdough loaf", price: "$4.50", box: [0.58, 0.5, 0.96, 0.92] },
  { title: "ACME GROCERS", item: "tinned tomatoes", price: "$2.40", box: [0.18, 0.28, 0.74, 0.72] },
];
let reelIndex = 0;
let reelCanvas = null;

function paintReel() {
  const tag = reelTags[reelIndex];
  const ctx = reelCanvas.getContext("2d");
  const w = reelCanvas.width;
  const h = reelCanvas.height;
  ctx.fillStyle = "#1c201c";
  ctx.fillRect(0, 0, w, h);
  const x = tag.box[0] * w;
  const y = tag.box[1] * h;
  const bw = (tag.box[2] - tag.box[0]) * w;
  const bh = (tag.box[3] - tag.box[1]) * h;
  ctx.fillStyle = "#f3efe4";
  ctx.fillRect(x, y, bw, bh);
  ctx.fillStyle = "#141612";
  ctx.font = "600 42px sans-serif";
  ctx.fillText(tag.title, x + 18, y + 56);
  ctx.font = "28px sans-serif";
  ctx.fillText(tag.item, x + 18, y + 100);
  ctx.fillText(tag.price, x + 18, y + 140);
}

function nextReel() {
  reelIndex = (reelIndex + 1) % reelTags.length;
  paintReel();
  report("reel", { frame: reelTags[reelIndex].title });
}

async function startReel() {
  reelCanvas = document.createElement("canvas");
  reelCanvas.width = 960;
  reelCanvas.height = 540;
  paintReel();
  stream = reelCanvas.captureStream(8);
  video.srcObject = stream;
  await video.play().catch((err) => {
    report("video-play", { name: err && err.name, message: err && err.message });
  });
  live = true;
  video.classList.add("live");
  blockedEl.hidden = true;
  report("reel", { frame: reelTags[reelIndex].title });
  window.setInterval(() => {
    if (lock || busy) return;
    nextReel();
  }, 6000);
}
let stream = null;
let cameras = [];
let cameraIndex = 0;
let facing = "environment";
let ref = "";

function report(step, detail) {
  const payload = JSON.stringify({
    step,
    ref: ref || undefined,
    detail,
  });
  fetch("log.php", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: payload,
    keepalive: true,
  })
    .then((res) => res.json())
    .then((body) => {
      if (body && body.ref) ref = body.ref;
    })
    .catch(() => undefined);
}

function cameraHint(err) {
  const name = err && err.name;
  if (!window.isSecureContext) return "The camera needs the secure site address.";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") return "Camera blocked. Allow it in the browser, or add a photo.";
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera found. Add a photo instead.";
  if (name === "NotReadableError") return "The camera is in use by another app.";
  return "Camera did not start. Add a photo instead.";
}

function stopStream() {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
  stream = null;
  live = false;
  video.classList.remove("live");
}

async function attach(videoConstraints) {
  stopStream();
  const next = await navigator.mediaDevices.getUserMedia({
    video: videoConstraints,
    audio: false,
  });
  stream = next;
  video.srcObject = next;
  await video.play().catch((err) => {
    report("video-play", { name: err && err.name, message: err && err.message });
  });
  live = true;
  video.classList.add("live");
  const track = next.getVideoTracks()[0];
  const settings = track ? track.getSettings() : {};
  facing = settings.facingMode || facing;
  video.classList.toggle("mirror", facing === "user" || /front|user|facetime/i.test(track ? track.label : ""));
  blockedEl.hidden = true;
  report("camera-open", {
    facing: settings.facingMode || null,
    width: settings.width || video.videoWidth,
    height: settings.height || video.videoHeight,
    label: track ? track.label : "",
    device: settings.deviceId ? String(settings.deviceId).slice(0, 8) : "",
  });
  return settings;
}

async function refreshCameras() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  const devices = await navigator.mediaDevices.enumerateDevices();
  cameras = devices.filter((device) => device.kind === "videoinput");
  const current = stream && stream.getVideoTracks()[0] && stream.getVideoTracks()[0].getSettings().deviceId;
  const found = cameras.findIndex((device) => device.deviceId === current);
  if (found >= 0) cameraIndex = found;
  report("cameras", {
    count: cameras.length,
    list: cameras.map((device) => ({
      label: device.label || "unlabeled",
      id: device.deviceId ? device.deviceId.slice(0, 8) : "",
    })),
  });
}

async function startCamera() {
  if (reel) {
    await startReel();
    return;
  }
  report("boot", {
    secure: window.isSecureContext,
    touch: navigator.maxTouchPoints || 0,
    width: window.innerWidth,
    height: window.innerHeight,
  });
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    report("camera-missing", {});
    blockedEl.hidden = false;
    return;
  }
  const tries = [
    { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    { facingMode: { ideal: "user" }, width: { ideal: 1280 }, height: { ideal: 720 } },
    true,
  ];
  let last = null;
  for (const constraints of tries) {
    try {
      await attach(constraints);
      last = null;
      break;
    } catch (err) {
      last = err;
      report("camera-fail", {
        name: err && err.name,
        message: err && err.message,
        constraint: constraints === true ? "any" : constraints.facingMode,
      });
    }
  }
  if (!live) {
    blockedEl.hidden = false;
    setNote(cameraHint(last));
    return;
  }
  await refreshCameras();
}

async function flipCamera() {
  if (reel) {
    nextReel();
    return;
  }
  report("flip", { from: facing, cameras: cameras.length });
  if (cameras.length > 1) {
    cameraIndex = (cameraIndex + 1) % cameras.length;
    const next = cameras[cameraIndex];
    try {
      await attach({
        deviceId: { exact: next.deviceId },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      });
      return;
    } catch (err) {
      report("flip-fail", { name: err && err.name, message: err && err.message, label: next.label });
    }
  }
  const nextFacing = facing === "user" ? "environment" : "user";
  try {
    await attach({ facingMode: { exact: nextFacing }, width: { ideal: 1280 }, height: { ideal: 720 } });
  } catch (err) {
    report("flip-fail", { name: err && err.name, message: err && err.message, facing: nextFacing });
    setNote("Only one camera on this device.");
    try {
      await attach({ facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } });
    } catch {
      blockedEl.hidden = !live;
    }
  }
}

document.querySelector("#shutter").addEventListener("click", () => {
  report("shutter", { live, width: video.videoWidth, height: video.videoHeight, facing });
  void readLive();
});
document.querySelector("#flip").addEventListener("click", () => void flipCamera());
document.querySelector("#photo").addEventListener("click", () => fileEl.click());
fileEl.addEventListener("change", () => {
  const file = fileEl.files && fileEl.files[0];
  fileEl.value = "";
  if (file) void readBlob(file);
});
pinEl.addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.act === "close") {
    lock = null;
    draw();
  }
  if (button.dataset.act === "down") nudge(-1);
  if (button.dataset.act === "up") nudge(1);
});
window.addEventListener("resize", draw);

fetch("brands.json")
  .then((res) => res.json())
  .then((rows) => {
    brands = rows;
    brandById = Object.fromEntries(rows.map((brand) => [brand.id, brand]));
  })
  .catch(() => setNote("Could not load the company list."));

window.addEventListener("error", (event) => {
  report("window-error", { message: event.message, source: event.filename, line: event.lineno });
});
window.addEventListener("unhandledrejection", (event) => {
  const reason = event.reason;
  report("unhandled", { message: reason && reason.message ? reason.message : String(reason) });
});

ring.hidden = false;
void startCamera();
