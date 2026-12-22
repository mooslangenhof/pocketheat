/* ===== Edit these values, then redeploy ===== */
const CONFIG = {
  price: 24.95,                    // pre-order price per lunchbox
  oldPrice: 29.95,                 // regular price after launch
  shipping: 6.95,                  // delivery in the Netherlands, per order
  maxPerOrder: 5,
  heatMinutes: 20,                 // "about ... minutes" everywhere on the page. Update after testing a full 700 ml box
  expected: "January 2027",        // when the shipment is expected
  pickupPlace: "Rotterdam Business School (Kralingse Zoom)",
  accountHolder: "Julia Agnieszka Kusmierska",
  iban: "NL67REVO0496005197",
  revolutLink: "https://revolut.me/juliakusmierska",
  instagram: "https://www.instagram.com/pocketheat.official/",
  address: "Hogeschool Rotterdam, Kralingse Zoom 91, 3063\u00a0ND Rotterdam",
  email: "1131137@hr.nl"           // for order, return and privacy questions
};

/* ---------- small helpers ---------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const eur = n => "€" + n.toFixed(2).replace(".", ",");
const root = document.documentElement, reduce = matchMedia("(prefers-reduced-motion: reduce)");
const onNetlify = /netlify\.app$/.test(location.hostname) || (location.protocol.startsWith("http") && !/claude|anthropic|localhost|127\.0\.0\.1/.test(location.hostname));

/* ---------- CONFIG values on the page ---------- */
{
  const put = (sel, v) => $$(sel).forEach(e => { e.textContent = v; });
  put("[data-price]", eur(CONFIG.price)); put("[data-old-price]", eur(CONFIG.oldPrice)); put("[data-ship]", eur(CONFIG.shipping));
  put("[data-expected]", CONFIG.expected); put("[data-pickup]", CONFIG.pickupPlace); put("[data-address]", CONFIG.address); put("[data-heat]", CONFIG.heatMinutes); put("[data-max]", CONFIG.maxPerOrder);
  $$("[data-ig]").forEach(a => { a.href = CONFIG.instagram; });
  const iban = CONFIG.iban.replace(/\s+/g, "").toUpperCase();
  put('[data-cfg="accountHolder"]', CONFIG.accountHolder); put('[data-cfg="iban"]', iban.replace(/(.{4})/g, "$1 ").trim()); $("#v-iban").dataset.raw = iban;
  if (CONFIG.email) { put("[data-email]", CONFIG.email); $$("[data-need-email]").forEach(e => { e.hidden = false; }); }
  $$("[data-contact]").forEach(e => {
    if (CONFIG.email) { const a = document.createElement("a"); a.href = "mailto:" + CONFIG.email; a.textContent = CONFIG.email; e.replaceChildren(a); }
    else { const t = document.createElement("span"); t.className = "tba"; t.textContent = onNetlify ? "message us on Instagram" : "team email goes here"; e.replaceChildren(t); }
  });
}

/* ---------- checkout: quantity, delivery, details, then Revolut ---------- */
{
  let qty = 1;
  const nameIn = $("#o-name"), emailIn = $("#o-email"), addrIns = ["#o-street", "#o-postcode", "#o-city"].map(s => $(s));
  const shipping = () => $("#d-ship").checked, total = () => qty * CONFIG.price + (shipping() ? CONFIG.shipping : 0);
  const update = () => {
    $("#qty").textContent = qty; $("#qty-minus").disabled = qty <= 1; $("#qty-plus").disabled = qty >= CONFIG.maxPerOrder;
    $("#addr").hidden = !shipping(); $("#d-help").hidden = shipping();
    $("#l-qty").textContent = qty; $("#l-sub").textContent = eur(qty * CONFIG.price); $("#l-ship").textContent = shipping() ? eur(CONFIG.shipping) : "Free"; $("#l-total").textContent = eur(total());
  };
  $("#qty-minus").addEventListener("click", () => { if (qty > 1) { qty--; update(); } });
  $("#qty-plus").addEventListener("click", () => { if (qty < CONFIG.maxPerOrder) { qty++; update(); } });
  $$('input[name="delivery"]').forEach(r => r.addEventListener("change", update));
  update();
  /* the old site kept a name and email in the browser. This one does not, and clears it */
  try { localStorage.removeItem("ph-order"); } catch (e) {}

  const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  const inv = (el, b) => b ? el.setAttribute("aria-invalid", "true") : el.removeAttribute("aria-invalid");
  const showErr = (input, err, bad) => { $(err).hidden = !bad; if (input) inv(input, bad); };
  nameIn.addEventListener("input", () => { if (nameIn.value.trim()) showErr(nameIn, "#o-name-err", false); });
  emailIn.addEventListener("input", () => { if (validEmail(emailIn.value.trim())) showErr(emailIn, "#o-email-err", false); });
  addrIns.forEach(i => i.addEventListener("input", () => { if (i.value.trim()) inv(i, false); if (addrIns.every(a => a.value.trim())) $("#o-addr-err").hidden = true; }));

  const go = step => {
    $("#co-step1").hidden = step !== 1; $("#co-step2").hidden = step !== 2;
    [["#co-p1", 1], ["#co-p2", 2]].forEach(([s, n]) => { const on = step === n; $(s).className = on ? "on" : ""; on ? $(s).setAttribute("aria-current", "step") : $(s).removeAttribute("aria-current"); });
    glide($("#checkout").getBoundingClientRect().top + scrollY - 96);
  };
  const makeCode = () => { const a = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; let c = "PH-"; for (let i = 0; i < 4; i++) c += a[Math.floor(Math.random() * a.length)]; return c; };
  const ascii = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9 .,'\-\/()+:@?]/g, "").replace(/\s+/g, " ").trim();
  /* backup: opens the buyer's own email app with everything filled in. Nothing is sent until they press send */
  const mailTo = (link, box, subject, text) => { $(box).hidden = !CONFIG.email; $(link).href = `mailto:${CONFIG.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`; };
  const save = async fields => {
    if (!onNetlify) return false;
    try { const r = await fetch("/", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() }); return r.ok; } catch (e) { return false; }
  };

  $("#co-step1").addEventListener("submit", async e => {
    e.preventDefault();
    const name = nameIn.value.trim(), email = emailIn.value.trim(), addr = addrIns.map(i => i.value.trim());
    const addrBad = shipping() && addr.some(v => !v);
    showErr(nameIn, "#o-name-err", !name); showErr(emailIn, "#o-email-err", !validEmail(email));
    showErr(null, "#o-addr-err", addrBad); addrIns.forEach(i => inv(i, shipping() && !i.value.trim()));
    if (!name || !validEmail(email) || addrBad) { const f = $("#co-step1 [aria-invalid]"); if (f) f.focus(); return; }

    const code = makeCode(), sum = total(), deliv = shipping() ? `Delivery to ${addr.join(", ")}` : "Pickup on campus", note = `${code} ${ascii(name)}`.slice(0, 60);
    $("#o-code").textContent = code; $("#o-sum").textContent = `${qty} × PocketHeat, ${shipping() ? "delivery" : "pickup"}, ${eur(sum)}`;
    $("#co-pay").textContent = `Pay ${eur(sum)}`; $("#co-pay").href = CONFIG.revolutLink; $("#co-amt").textContent = eur(sum); $("#co-note").textContent = note;
    $("#bt-amt").textContent = eur(sum); $("#bt-ref").textContent = note; $("#o-email2").textContent = email;
    $("#o-details").textContent = `Order ${code}\nName: ${name}\nEmail: ${email}\nLunchboxes: ${qty}\n${deliv}\nTotal: ${eur(sum)}`;
    mailTo("#o-mail", "#o-backup", `PocketHeat order ${code}`, $("#o-details").textContent);
    $("#o-saved").hidden = true; $("#o-copybox").hidden = true;
    go(2); drawQR();
    /* saved with Netlify Forms. If that fails, the buyer is asked to send the details */
    const ok = await save({ "form-name": "order", "bot-field": "", order: code, name, email, quantity: String(qty), delivery: shipping() ? "delivery" : "pickup", street: addr[0] || "", postcode: addr[1] || "", city: addr[2] || "", total: eur(sum) });
    $("#o-saved").hidden = !ok; $("#o-copybox").hidden = ok;
    $("#co-pay").focus({ preventScroll: true });
  });
  $("#co-back").addEventListener("click", () => { go(1); nameIn.focus({ preventScroll: true }); });

  /* QR code of the Revolut page, loaded only when someone reaches the payment step */
  let qr = null;
  function drawQR() {
    qr ||= new Promise((ok, no) => { const s = document.createElement("script"); s.src = "qrcode.js"; s.onload = ok; s.onerror = no; document.head.append(s); });
    qr.then(() => { const q = qrcode(0, "M"); q.addData(CONFIG.revolutLink); q.make(); $("#co-qr").innerHTML = q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, () => { $("#co-qr-box").hidden = true; });
  }

  /* withdrawal, needed for webshops in the EU since 19 June 2026 */
  $("#wd").addEventListener("submit", async e => {
    e.preventDefault();
    const n = $("#w-name"), m = $("#w-email"), name = n.value.trim(), email = m.value.trim(), order = $("#w-order").value.trim();
    inv(n, !name); inv(m, !validEmail(email)); const bad = !name || !validEmail(email); $("#w-err").hidden = !bad;
    if (bad) { $("#wd [aria-invalid]").focus(); return; }
    const sent = new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
    $("#w-text").textContent = `I withdraw from my PocketHeat order.\nOrder code: ${order || "not known"}\nName: ${name}\nEmail: ${email}\nSent: ${sent}`;
    mailTo("#w-mail", "#w-backup", `PocketHeat withdrawal ${order || name}`, $("#w-text").textContent);
    const ok = await save({ "form-name": "withdrawal", "bot-field": "", order, name, email, sent });
    $("#w-msg").textContent = ok ? "We received your withdrawal. We will confirm it by email. Keep this copy:" : `We could not send this from the site. Please send this message to ${CONFIG.email || "@pocketheat.official on Instagram"}:`;
    $("#wd").hidden = true; $("#w-done").hidden = false;
  });

  /* copy buttons */
  $$("[data-copy]").forEach(btn => { const label = btn.textContent; btn.addEventListener("click", () => {
    const el = document.getElementById(btn.dataset.copy), back = ms => setTimeout(() => { btn.classList.remove("done1"); btn.textContent = label; }, ms);
    const fallback = () => { const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = "Selected"; back(2200); };
    try { navigator.clipboard.writeText(el.dataset.raw || el.textContent).then(() => { btn.classList.add("done1"); btn.textContent = "Copied"; back(1800); }, fallback); } catch (e) { fallback(); }
  }); });
}

/* ---------- team: names and photo point at each other ---------- */
{
  /* hot: clickable area in % of the photo. spot: centre and size of the light */
  const TEAM = [
    { name: "Julia", role: "CEO", z: 1, hot: [40, 24, 14, 10], spot: [47.9, 31, 10, 11] },
    { name: "Alexandre", role: "Procurement Manager", z: 2, hot: [25.7, 24.5, 15.3, 20.5], spot: [35.3, 33, 12, 13] },
    { name: "Ayoub", role: "Sales Manager", z: 2, hot: [51, 26.5, 12.7, 18.5], spot: [58.1, 35, 10, 12] },
    { name: "Grace", role: "HR Manager", z: 3, hot: [20, 35, 17.3, 44.5], spot: [28.5, 56, 14, 30] },
    { name: "Moos", role: "Financial Manager", z: 3, hot: [35.3, 33.5, 22.4, 52], spot: [46.5, 59, 15, 34] },
    { name: "Terézia", role: "Marketing Manager", z: 3, hot: [56.7, 33.8, 17.3, 45.7], spot: [65, 56, 14, 30] }
  ];
  const crew = $("#crew"), spot = $("#spot"), list = $("#names"), rows = []; let hover = null, pin = null;
  const draw = () => {
    const i = hover ?? pin; crew.classList.toggle("pick", i !== null);
    rows.forEach((r, j) => { r.classList.toggle("on", j === i); r.setAttribute("aria-pressed", String(j === pin)); });
    if (i !== null) { const [x, y, w, h] = TEAM[i].spot; spot.style.cssText = `left:${x}%;top:${y}%;width:${w * 2.1}%;height:${h * 2.1}%`; }
  };
  TEAM.forEach((p, i) => {
    const li = document.createElement("li"), b = document.createElement("button"), n = document.createElement("b"), r = document.createElement("span"), hot = document.createElement("button");
    b.type = hot.type = "button"; n.textContent = p.name; r.textContent = p.role; b.append(n, r); li.append(b); list.append(li); rows.push(b);
    hot.className = "hit"; hot.tabIndex = -1; hot.setAttribute("aria-label", `${p.name}, ${p.role}`); const [x, y, w, h] = p.hot; hot.style.cssText = `left:${x}%;top:${y}%;width:${w}%;height:${h}%;z-index:${p.z}`; crew.append(hot);
    for (const el of [b, hot]) {
      el.addEventListener("pointerenter", e => { if (e.pointerType === "mouse") { hover = i; draw(); } });
      el.addEventListener("pointerleave", () => { hover = null; draw(); });
      el.addEventListener("click", e => { e.stopPropagation(); pin = pin === i ? null : i; draw(); });
    }
    b.addEventListener("focus", () => { if (b.matches(":focus-visible")) { hover = i; draw(); } }); b.addEventListener("blur", () => { hover = null; draw(); });
  });
  document.addEventListener("click", () => { if (pin !== null) { pin = null; draw(); } });
}

/* ---------- menu and legal windows ---------- */
const menu = $("#menu"), legal = $("#legal");
$("#open-menu").addEventListener("click", () => menu.showModal());
$$("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
legal.addEventListener("click", e => { if (e.target === legal) legal.close(); });
function openLegal(part) {
  if (menu.open) menu.close();
  if (!legal.open) { $("#wd").hidden = false; $("#w-done").hidden = true; legal.showModal(); }
  const el = $("#l-" + part); legal.scrollTop = part === "privacy" ? 0 : el.offsetTop - 104; el.style.outline = "none"; el.focus({ preventScroll: true });
}

/* ---------- page state ---------- */
const tour = $("#tour"), stage = $("#stage"), scene = $("#scene"), fx = $("#fx"), fxc = fx.getContext("2d"), stops = $$(".stop"), track = $("#track"), bead = $("i", track), clock = $("#clock"), clockIn = $("em", clock);
const nav = $("#nav"), bar = $("#bar"), view = $("#view"), vc = $("#vc"), vctx = vc.getContext("2d"), tags = $$("#tags span");
let R = null, live = root.classList.contains("live"), raf = 0, last = 0, geo = { top: 0, span: 1 }, W = 1, H = 1, wide = true, ratio = Math.min(devicePixelRatio || 1, innerWidth < 900 ? 2 : 1.75);
let seeTour = true, seeView = false, geoDirty = true, dirty = true, cold = true, glideTo = null, slow = 0, frames = 0, drop = false, lastY = -1, moved = 0;
const wake = () => { if (!raf && !document.hidden) raf = requestAnimationFrame(tick); };
const LAST = 6, TAU = Math.PI * 2;

/* soft knee: small speeds pass almost unchanged, large ones level off near k */
const knee = (v, k) => k * Math.tanh(v / k);

/* ---------- the tour: one value per stop, 0 (hero) to 6 ---------- */
const FOV = .62, LENS = 2 * Math.tan(FOV / 2);
const KEY = {
  yaw: [.62, .34, 1.04, .72, -.24, .3, -.52], pitch: [.42, .72, .34, .94, .13, .84, .2], ty: [38, 66, 38, 44, 36, 60, 138],
  w: [420, 700, 520, 470, 520, 660, 720], h: [262, 480, 290, 322, 325, 500, 590], x: [.44, .38, .36, .36, .36, .38, .36], y: [.02, -.12, 0, .04, -.24, -.17, -.06],
  pw: [292, 405, 300, 285, 284, 395, 420], py: [.36, .2, .34, .36, .1, .18, .22]
};
const key = (k, p) => { const i = Math.min(LAST - 1, Math.floor(p)); return mix(KEY[k][i], KEY[k][i + 1], ss(.08, .92, p - i)); };
function boxAt(p) {
  const lid = ss(.08, .62, p) - ss(1.42, 1.94, p) + ss(4.6, 4.97, p) - ss(5.1, 5.8, p), seal = ss(.3, .84, p) - ss(1.08, 1.6, p) + ss(4.68, 5, p) - ss(5.1, 5.8, p), apart = ss(5.12, 5.92, p);
  return { lidLift: 95 * lid + 250 * apart, lidZ: -175 * lid - 40 * apart, lidRoll: 1.25 * lid + .35 * apart, sealLift: 40 * seal + 150 * apart, sealZ: -112 * seal, sealRoll: 1.1 * seal, potLift: 78 * apart,
    slider: ss(2.3, 2.85, p), food: Math.max(ss(.5, .96, p) - ss(5.12, 5.55, p), 0), power: ss(2.86, 3, p) - ss(5.1, 5.3, p) };
}
function camAt(p, asp, w) {
  const vis = w ? Math.max(key("w", p) / asp, key("h", p)) : key("pw", p) / asp, c = PH3D.orbit(key("yaw", p), key("pitch", p), vis / LENS, [0, key("ty", p), 0]);
  c.fov = FOV; c.shift = w ? [key("x", p) + Math.max(0, W - 1504) / W * .5, key("y", p)] : [0, key("py", p)]; return c;
}
const GROUND = { groundCol: [.09, .1, .11], groundA: .5, expo: .84 };

/* room colour: cold while you pack, warm as the clock runs, orange when the lid opens, cold again when you wash up */
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), COL = [["#E3E8E9", "#4F5A5E"], ["#FFD9B0", "#4A3A2E"], ["#FF7F00", "#3B2412"]].map(a => a.map(rgb));
const heatAt = p => p < 4.6 ? clamp((p - 3) / 1.6) : p < 5.25 ? 1 + clamp((p - 4.6) / .4) : 2 - 2 * clamp((p - 5.25) / .75);
const minutesAt = p => CONFIG.heatMinutes * clamp((p - 3) / 1.6);
let roomWas = "", minWas = -1, hotWas = null;
function room(p) {
  const h = heatAt(p), i = h >= 1 ? 1 : 0, f = h - i, c = [0, 1].map(k => "rgb(" + COL[i][k].map((v, j) => Math.round(mix(v, COL[i + 1][k][j], f))).join() + ")");
  if (c[0] !== roomWas) { roomWas = c[0]; stage.style.backgroundColor = c[0]; stage.style.setProperty("--m", c[1]); }
  const hot = onStage && h > 1.35; if (hot !== hotWas) { hotWas = hot; nav.classList.toggle("hot", hot); bar.classList.toggle("hot", hot); }
  const m = Math.round(minutesAt(p)); if (m !== minWas) { minWas = m; clockIn.innerHTML = String(m).split("").map(d => `<b${d === "1" ? ' class="half"' : ""}>${d}</b>`).join("") + "<small>min</small>"; }
  bead.style.transform = `scaleX(${clamp((p - .5) / 5.5).toFixed(4)})`;
}

/* text: one fade out and one fade in per burst, however many stops fly past */
let target = 0, sp = null, cp = null, active = 0; const pace = { v: 0, fast: false, hid: false };
function show(n) {
  active = n; stops.forEach((s, i) => { s.classList.toggle("on", i === n); s.classList.toggle("next", i > n); s.inert = i !== n; });
  track.classList.toggle("on", n > 0); $$("button", track).forEach((b, i) => i + 1 === n ? b.setAttribute("aria-current", "step") : b.removeAttribute("aria-current"));
}
function follow(y, dt) {
  const was = target; target = clamp((y - geo.top) / geo.span) * LAST; const n = Math.round(target), v = Math.abs(target - was) / dt;
  pace.v += (v - pace.v) * (1 - Math.exp(-dt * (v > pace.v ? 25 : 7))); pace.fast = pace.v > (pace.fast ? 1 : 1.6);
  if (pace.fast) { if (n !== active && !pace.hid) { pace.hid = true; stops[active].classList.remove("on"); } }
  else if (pace.hid || Math.abs(target - active) > .54) { pace.hid = false; if (n === active) stops[n].classList.add("on"); else show(n); }
}

/* steam: one soft puff drawn once, then stamped. Only while the box is on and open */
const puff = document.createElement("canvas"); { puff.width = puff.height = 96; const c = puff.getContext("2d"), g = c.createRadialGradient(48, 48, 0, 48, 48, 48); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, 96, 96); }
const steam = Array.from({ length: 30 }, () => ({ x: -24 + (Math.random() - .5) * 130, z: (Math.random() - .5) * 64, age: Math.random() * 2.6, life: 2.2 + Math.random(), s: .7 + Math.random() * .6 }));
let steamed = false;
function drawSteam(cam, k, dt) {
  if (k <= 0) { if (steamed) { fxc.clearRect(0, 0, fx.width, fx.height); steamed = false; } return; }
  fxc.clearRect(0, 0, fx.width, fx.height); steamed = true; const q0 = scene.width / W, unit = H / (LENS * Math.hypot(...cam.eye.map((v, i) => v - cam.target[i])));
  for (const p of steam) {
    p.age += dt; if (p.age > p.life) p.age = 0; const a = p.age / p.life, q = R.project(cam, [p.x + Math.sin(a * 5 + p.z) * 9, 58 + a * 150, p.z]), r = (20 + 40 * a) * p.s * unit;
    fxc.globalAlpha = .3 * Math.sin(Math.PI * a) * k; fxc.drawImage(puff, q[0] / q0 - r, q[1] / q0 - r, r * 2, r * 2);
  }
  fxc.globalAlpha = 1;
}

let shadowKey = "";
function sizeGL(w, h) { const q = Math.min(ratio, Math.max(1, Math.sqrt((w < 900 ? 1.5e6 : 2.9e6) / (w * h)))), a = Math.round(w * q), b = Math.round(h * q); if (scene.width !== a || scene.height !== b) { scene.width = a; scene.height = b; } }
function paint(cam, s) { const k = [s.lidLift, s.sealLift, s.potLift, s.slider, s.food, s.lidZ].map(v => (+v).toFixed(2)).join(); R.render(cam, s, { ...GROUND, shadow: k !== shadowKey }); shadowKey = k; }
function drawTour(dt) {
  sizeGL(W, H); const cam = camAt(cp, W / H, wide), s = boxAt(cp); paint(cam, s); if (cold) { cold = false; stage.classList.add("drawn"); }
  drawSteam(cam, clamp(ss(4.8, 5, cp) - ss(5.1, 5.4, cp)), dt);
  /* the minutes rise from behind the box and sink back when lunch is ready */
  const up = ss(3.12, 3.7, cp) - ss(4.62, 4.86, cp);
  if (up > 0) { const k = scene.width / W, q = R.project(cam, [0, 60, 0]), h = clock.offsetHeight, w = clockIn.offsetWidth; clock.style.visibility = "visible"; clock.style.transform = `translate(${(q[0] / k - w * .44).toFixed(1)}px,${(q[1] / k - h).toFixed(1)}px)`; clockIn.style.transform = `translateY(${((1 - up) * 104).toFixed(2)}%)`; }
  else if (clock.style.visibility !== "hidden") clock.style.visibility = "hidden";
}

/* ---------- the viewer ---------- */
const V = { mode: "closed", yaw: .62, pitch: .4, zoom: 1, vy: 0, lid: 0, apart: 0 }, G = { yaw: .62, pitch: .4, zoom: 1 }, PTR = new Map(); let VW = 1, VH = 1, viewDirty = true, pinch = 0;
function drawView(dt) {
  const f = reduce.matches ? 1 : 1 - Math.exp(-dt * 7), t = { lid: V.mode === "open" ? 1 : 0, apart: V.mode === "apart" ? 1 : 0 }; let go = viewDirty; viewDirty = false;
  if (!PTR.size && Math.abs(V.vy) > .0004 && !reduce.matches) { G.yaw += V.vy * dt * 60; V.vy *= Math.exp(-dt * 4.5); go = true; } else if (!PTR.size) V.vy = 0;
  for (const k of ["lid", "apart"]) { const d = t[k] - V[k]; if (Math.abs(d) > .0008) { V[k] += d * f; go = true; } else V[k] = t[k]; }
  for (const k of ["yaw", "pitch", "zoom"]) { const d = G[k] - V[k]; if (Math.abs(d) > .0004) { V[k] += d * (PTR.size ? 1 - Math.exp(-dt * 40) : f); go = true; } else V[k] = G[k]; }
  if (!go) return false;
  const l = V.lid, a = V.apart, asp = VW / VH, hh = mix(mix(250, 390, l), 520, a), ww = mix(mix(330, 350, l), VW < 700 ? 470 : 420, a), vis = Math.max(hh, ww / asp) / V.zoom;
  const cam = PH3D.orbit(V.yaw, V.pitch, vis / LENS, [0, mix(mix(36, 72, l), 146, a), 0]); cam.fov = FOV; if (VW < 700) cam.shift = [-.16 * a, 0];
  sizeGL(VW, VH);
  paint(cam, { lidLift: 95 * l + 250 * a, lidZ: -175 * l - 40 * a, lidRoll: 1.25 * l + .35 * a, sealLift: 40 * l + 150 * a, sealZ: -112 * l, sealRoll: 1.1 * l, potLift: 78 * a, slider: 1, food: 1 - a, power: 0 });
  if (vc.width !== scene.width || vc.height !== scene.height) { vc.width = scene.width; vc.height = scene.height; } else vctx.clearRect(0, 0, vc.width, vc.height);
  vctx.drawImage(scene, 0, 0); cold = true;
  const k = scene.width / VW, P = [[0, 310, -40], [-24, 212, 0], [-24, 112, 0], [0, 22, 0]], right = Math.max(...[-1, 1].map(x => R.project(cam, [x * 124, 30, 0])[0] / k), VW / 2 + 60);
  tags.forEach((e, i) => { const q = R.project(cam, P[i]); e.style.visibility = a > .9 ? "visible" : "hidden"; if (a > .9) e.style.transform = `translate(${Math.min(right + 10, VW - e.offsetWidth - 8).toFixed(1)}px,${(q[1] / k - 10).toFixed(1)}px)`; });
  return true;
}
const poke = () => { viewDirty = true; wake(); };
$$("[data-mode]").forEach(b => b.addEventListener("click", () => {
  V.mode = b.dataset.mode; $$("[data-mode]").forEach(o => o.setAttribute("aria-pressed", String(o === b)));
  const near = y => y + Math.round((V.yaw - y) / TAU) * TAU; [G.yaw, G.pitch] = V.mode === "open" ? [near(.4), .7] : V.mode === "apart" ? [near(-.5), .16] : [near(.62), .4]; G.zoom = 1; V.vy = 0; poke();
}));
$$("[data-zoom]").forEach(b => b.addEventListener("click", () => { G.zoom = clamp(G.zoom * b.dataset.zoom, .7, 2.2); poke(); }));
view.addEventListener("pointerdown", e => { if (e.button) return; view.setPointerCapture(e.pointerId); PTR.set(e.pointerId, [e.clientX, e.clientY]); V.vy = 0; if (PTR.size === 2) { const [a, b] = [...PTR.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) / G.zoom; } });
view.addEventListener("pointermove", e => { const o = PTR.get(e.pointerId); if (!o) return; const dx = e.clientX - o[0], dy = e.clientY - o[1]; PTR.set(e.pointerId, [e.clientX, e.clientY]);
  if (PTR.size === 2) { const [a, b] = [...PTR.values()]; G.zoom = clamp(Math.hypot(a[0] - b[0], a[1] - b[1]) / pinch, .7, 2.2); } else { G.yaw -= dx * .008; V.vy = -dx * .008; if (e.pointerType === "mouse") G.pitch = clamp(G.pitch + dy * .006, -.2, 1.35); } poke(); });
for (const t of ["pointerup", "pointercancel"]) view.addEventListener(t, e => { PTR.delete(e.pointerId); poke(); });
view.addEventListener("keydown", e => { const d = { ArrowLeft: [-.25, 0], ArrowRight: [.25, 0], ArrowUp: [0, .15], ArrowDown: [0, -.15] }[e.key]; if (!d) return; e.preventDefault(); G.yaw += d[0]; G.pitch = clamp(G.pitch + d[1], -.2, 1.35); poke(); });

/* ---------- scrolling to places ---------- */
function glide(y) { y = clamp(y, 0, root.scrollHeight - innerHeight); const a = scrollY, d = y - a; if (reduce.matches || Math.abs(d) < 2) { glideTo = null; scrollTo(0, y); return; } glideTo = { a, d, t0: 0, ms: clamp(600 + Math.abs(d) * .24, 700, 2400) }; wake(); }
for (const e of ["wheel", "touchstart", "keydown", "pointerdown"]) addEventListener(e, () => { glideTo = null; }, { passive: true, capture: true });
document.addEventListener("click", e => {
  const a = e.target.closest("[data-stop],[data-legal],a[href^='#']"); if (!a) return; e.preventDefault();
  if (a.dataset.legal) return openLegal(a.dataset.legal);
  if (menu.open) menu.close();
  if (a.dataset.stop) { const n = +a.dataset.stop; return glide(live ? geo.top + geo.span * n / LAST : $$(".step")[n].getBoundingClientRect().top + scrollY - 40); }
  const id = a.getAttribute("href").slice(1), el = id === "top" ? null : document.getElementById(id);
  glide(el ? el.getBoundingClientRect().top + scrollY - (id === "order" ? 0 : 20) : 0);
  const f = id === "order" ? $("#order-title") : el; if (f) { if (!f.hasAttribute("tabindex")) f.tabIndex = -1; f.style.outline = "none"; f.focus({ preventScroll: true }); }
});

/* ---------- one frame loop for the tour, the viewer and the glides ---------- */
function measure() {
  geoDirty = false; W = stage.clientWidth; H = stage.clientHeight; wide = W >= 900 && W / H > 1 || H <= 520 && W >= H; geo = { top: tour.offsetTop, span: Math.max(1, tour.offsetHeight - H) }; VW = view.clientWidth; VH = view.clientHeight;
  if (live && !wide) { const top = nav.offsetHeight, room = Math.max(120, stops[0].offsetTop - top - 14); KEY.py[0] = 1 - 2 * (top + room / 2) / H; KEY.pw[0] = Math.max(292, 292 * .54 * W / room); }   /* phones: the first box fits the space above the headline */
  if (fx.width !== W || fx.height !== H) { fx.width = W; fx.height = H; } dirty = viewDirty = true;
}
let onStage = true;
function chrome(y) {
  const on = onStage = live && y < geo.top + geo.span + 2; nav.classList.toggle("solid", live ? !on : y > 8); nav.classList.toggle("live-stage", on);
  if (!on) { hotWas = false; nav.classList.remove("hot"); bar.classList.remove("hot"); } bar.classList.toggle("solid", !on);
}
let barWas = null; const barState = { hero: true, order: false };
function setBar() { const off = barState.hero || barState.order; if (off !== barWas) { barWas = off; bar.classList.toggle("off", off); geoDirty = true; wake(); } }
function tick(now) {
  raf = 0; const real = now - last; last = now; const dt = real > 250 ? 1 / 60 : clamp(real / 1000, .001, .05);
  /* 1. reads */
  if (geoDirty) measure();
  if (glideTo) { glideTo.t0 ||= now; const k = clamp((now - glideTo.t0) / glideTo.ms); scrollTo(0, glideTo.a + glideTo.d * (.5 - Math.cos(Math.PI * k) / 2)); if (k >= 1) glideTo = null; }
  const y = scrollY; if (y !== lastY) { lastY = y; moved = now; chrome(y); }
  let busy = false;
  /* 2. the tour */
  if (live && seeTour) {
    follow(y, clamp(real / 1000, .004, .25));                               /* real time, so a slow phone does not misread the speed */
    const back = sp === null || !seenLast; if (back) sp = cp = target;
    sp += (target - sp) * (1 - Math.exp(-dt * 20)); if (Math.abs(target - sp) < 2e-4) sp = target;   /* clock and warmth: 50 ms behind the scroll, nothing else */
    const was = cp, gap = sp - cp; cp += knee(gap * 12, 1.5) * dt; if (Math.abs(sp - cp) < 2e-4) cp = sp;  /* camera and box: at most 1.5 stops a second */
    room(sp); busy = true;
    if (R && (cp !== was || back || dirty || cold || cp > 4.8 && cp < 5.4)) { dirty = false; drawTour(dt); }
  }
  seenLast = seeTour;
  /* 3. the viewer */
  if (R && seeView && drawView(dt)) busy = true;
  /* 4. sharpness only steps down once the page is at rest */
  if (busy && real < 250) { slow += real; if (++frames >= 90) { if (slow / frames > 24 && ratio > 1) drop = true; slow = frames = 0; } }
  if (drop && now - moved > 300) { drop = false; ratio = Math.max(1, ratio - .25); dirty = viewDirty = true; }
  /* 5. next frame, or sleep */
  if (!raf && !document.hidden && (busy || glideTo || PTR.size)) raf = requestAnimationFrame(tick);
}
let seenLast = false;
addEventListener("scroll", () => { if (live) wake(); else chrome(scrollY); }, { passive: true });
document.addEventListener("visibilitychange", () => { if (!document.hidden) { last = performance.now(); wake(); } });
{ let w0 = innerWidth, h0 = innerHeight; addEventListener("resize", () => { if (innerWidth !== w0 || Math.abs(innerHeight - h0) > 130 || innerWidth >= 900) { w0 = innerWidth; h0 = innerHeight; geoDirty = true; wake(); } }); new ResizeObserver(() => { geoDirty = true; wake(); }).observe(document.body); }
{
  const io = new IntersectionObserver(es => { for (const e of es) { if (e.target === tour) seeTour = e.isIntersecting; if (e.target === view) { seeView = e.isIntersecting; viewDirty = true; } } wake(); }, { rootMargin: "80px 0px" }); io.observe(tour); io.observe(view);
  const b = new IntersectionObserver(es => { for (const e of es) e.target.id === "order" ? barState.order = e.isIntersecting : barState.foot = e.isIntersecting; setBar(); }); b.observe($("#order"));
  const heroOut = () => { barState.hero = scrollY < (live ? geo.span / LAST * .5 : innerHeight * .8); setBar(); }; addEventListener("scroll", heroOut, { passive: true }); heroOut();
  const g = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add("seen"); g.unobserve(e.target); } }), { rootMargin: "0px 0px -12% 0px", threshold: .06 }); $$("[data-g]").forEach(s => { $$("[data-r]", s).forEach((r, i) => r.style.setProperty("--i", i)); g.observe(s); });
  const links = $$(".links a"), n = new IntersectionObserver(es => es.forEach(e => { const l = links.find(a => a.getAttribute("href") === "#" + e.target.id); if (l) e.isIntersecting ? l.setAttribute("aria-current", "true") : l.removeAttribute("aria-current"); }), { rootMargin: "-45% 0px -50% 0px" }); ["box", "turn", "team", "questions"].forEach(id => n.observe(document.getElementById(id)));
}
/* Netlify adds its badge after the page loads */
{ const look = () => { root.classList.toggle("badge", !!document.getElementById("nl-badge-frame")); geoDirty = true; wake(); }; new MutationObserver(look).observe(document.body, { childList: true }); look(); }
function setLive(on) {
  live = on && !!R; root.classList.toggle("live", live); stops.forEach((s, i) => { s.inert = live && i !== active; }); sp = null; barWas = null; geoDirty = true; chrome(scrollY); wake();
}
reduce.addEventListener("change", () => setLive(!reduce.matches));
if (live) stops.forEach((s, i) => { s.inert = i > 0; });
chrome(scrollY);

/* ---------- start: shaders, textures and shadow map are built and drawn once before the first scroll ---------- */
(async () => {
  window.PH3D_FONT_B = window.PH3D_FONT_M = "Poppins";
  try { await Promise.race([Promise.all([document.fonts.load("700 60px Poppins"), document.fonts.load("500 60px Poppins")]), new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  try {
    R = PH3D.create(scene); measure(); sizeGL(W, H);
    for (const p of [5, 6, 3, 0]) R.render(camAt(p, W / H, wide), boxAt(p), GROUND);
    shadowKey = ""; dirty = true; wake();
  } catch (e) { R = null; root.classList.add("flat"); setLive(false); }
})();
