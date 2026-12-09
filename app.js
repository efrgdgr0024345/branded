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
  if (text) noteTimer = window.setTimeout(() => setNote(""), 1600);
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
  return String(value).replace(/[&<>"']/g, (ch) => ({ "&": "&", "<": "<", ">": ">", '"': """, "'": "&#39;" }[ch]));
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
    if (!result.ok) {
      setNote(result.error || "Could not read that.");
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

async function startCamera() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    blockedEl.hidden = false;
    return;
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    live = true;
    video.classList.add("live");
    blockedEl.hidden = true;
  } catch {
    blockedEl.hidden = false;
  }
}

document.querySelector("#shutter").addEventListener("click", () => void readLive());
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

ring.hidden = false;
void startCamera();
