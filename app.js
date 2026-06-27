const cfg = window.APP_CONFIG;
const hasSupabaseConfig = cfg.SUPABASE_URL && cfg.SUPABASE_URL.startsWith("http") && cfg.SUPABASE_ANON_KEY && !cfg.SUPABASE_ANON_KEY.includes("INCOLLA");
const db = hasSupabaseConfig ? window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY) : null;

let map;
let userPosition = null;
let addingMode = false;
let markers = new Map();
let localRows = JSON.parse(localStorage.getItem("parking_rows_v1") || "[]");

const statusText = document.getElementById("statusText");
const signalBtn = document.getElementById("signalBtn");
const cancelBtn = document.getElementById("cancelBtn");
const locateBtn = document.getElementById("locateBtn");
const hintText = document.getElementById("hintText");
const toast = document.getElementById("toast");

function init() {
  map = L.map("map", { zoomControl: false }).setView(cfg.DEFAULT_CENTER, cfg.DEFAULT_ZOOM);
  L.control.zoom({ position: "bottomright" }).addTo(map);

  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 20,
    attribution: '&copy; OpenStreetMap contributors'
  }).addTo(map);

  map.on("click", onMapClick);
  signalBtn.addEventListener("click", startAdding);
  cancelBtn.addEventListener("click", stopAdding);
  locateBtn.addEventListener("click", locateUser);

  locateUser(false);
  loadParkings();
  subscribeRealtime();
  setInterval(loadParkings, 30000);
  setInterval(refreshMarkerAges, 30000);

  if (!hasSupabaseConfig) {
    statusText.textContent = "Modalità demo locale: configura Supabase per condividerla.";
  }
}

function startAdding() {
  addingMode = true;
  signalBtn.textContent = "Tocca il punto sulla mappa";
  cancelBtn.classList.remove("hidden");
  hintText.textContent = "Scegli il punto preciso del parcheggio libero. Puoi anche usare il pulsante posizione.";
  map.getContainer().style.cursor = "crosshair";
}

function stopAdding() {
  addingMode = false;
  signalBtn.textContent = "Segnala parcheggio libero";
  cancelBtn.classList.add("hidden");
  hintText.textContent = "Tocca il pulsante, poi scegli il punto sulla mappa. I parcheggi scadono automaticamente.";
  map.getContainer().style.cursor = "";
}

async function onMapClick(e) {
  if (!addingMode) return;
  const note = prompt("Nota opzionale, esempio: davanti al civico 12, lato destro");
  await createParking(e.latlng.lat, e.latlng.lng, note || "");
  stopAdding();
}

function locateUser(showToast = true) {
  if (!navigator.geolocation) {
    showMessage("Geolocalizzazione non disponibile su questo dispositivo.");
    return;
  }
  navigator.geolocation.getCurrentPosition(pos => {
    userPosition = [pos.coords.latitude, pos.coords.longitude];
    map.setView(userPosition, Math.max(map.getZoom(), 17));
    L.circleMarker(userPosition, { radius: 7, weight: 3, color: "#111827", fillColor: "#2563eb", fillOpacity: 1 }).addTo(map);
    statusText.textContent = hasSupabaseConfig ? "Mappa aggiornata in tempo reale" : "Modalità demo locale";
    if (showToast) showMessage("Posizione trovata.");
  }, () => {
    statusText.textContent = hasSupabaseConfig ? "Mappa online" : "Modalità demo locale";
    if (showToast) showMessage("Non riesco a leggere la posizione. Puoi usare comunque la mappa.");
  }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 });
}

async function createParking(lat, lng, note) {
  const now = new Date();
  const expires = new Date(now.getTime() + cfg.PARKING_EXPIRY_MINUTES * 60000);
  const row = {
    lat,
    lng,
    stato: "libero",
    nota: note,
    created_at: now.toISOString(),
    expires_at: expires.toISOString()
  };

  if (db) {
    const { error } = await db.from("parcheggi").insert(row);
    if (error) return showMessage("Errore salvataggio: " + error.message);
  } else {
    row.id = crypto.randomUUID();
    localRows.push(row);
    saveLocal();
  }
  showMessage("Parcheggio libero segnalato.");
  await loadParkings();
}

async function loadParkings() {
  const rows = db ? await fetchRemoteRows() : fetchLocalRows();
  renderRows(rows);
  statusText.textContent = `${rows.filter(r => r.stato === "libero" && !isExpired(r)).length} parcheggi liberi visibili`;
}

async function fetchRemoteRows() {
  const cutoffOccupied = new Date(Date.now() - cfg.SHOW_OCCUPIED_FOR_MINUTES * 60000).toISOString();
  const { data, error } = await db
    .from("parcheggi")
    .select("*")
    .or(`stato.eq.libero,and(stato.eq.occupato,occupied_at.gte.${cutoffOccupied})`)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    showMessage("Errore lettura dati: " + error.message);
    return [];
  }
  return data || [];
}

function fetchLocalRows() {
  const cutoffOccupied = Date.now() - cfg.SHOW_OCCUPIED_FOR_MINUTES * 60000;
  return localRows.filter(r => r.stato === "libero" || (r.stato === "occupato" && new Date(r.occupied_at).getTime() >= cutoffOccupied));
}

function renderRows(rows) {
  const visibleIds = new Set(rows.map(r => r.id));
  for (const [id, marker] of markers.entries()) {
    if (!visibleIds.has(id)) {
      map.removeLayer(marker);
      markers.delete(id);
    }
  }
  rows.forEach(row => {
    if (isExpired(row) && row.stato === "libero") return;
    const existing = markers.get(row.id);
    if (existing) {
      existing.setIcon(makeIcon(row));
      existing.options.parkingRow = row;
      existing.setPopupContent(popupHtml(row));
    } else {
      const marker = L.marker([row.lat, row.lng], { icon: makeIcon(row) })
        .addTo(map)
        .bindPopup(popupHtml(row));
      marker.options.parkingRow = row;
      markers.set(row.id, marker);
    }
  });
}

function makeIcon(row) {
  const cls = row.stato === "occupato" ? "markerOccupied" : isOld(row) ? "markerOld" : "markerFree";
  return L.divIcon({
    className: "",
    html: `<div class="markerPin ${cls}"></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -26]
  });
}

function popupHtml(row) {
  if (row.stato === "occupato") {
    return `<p class="popupTitle">Parcheggio occupato</p><p class="popupMeta">Segnalato come non più libero.</p>`;
  }
  const min = minutesAgo(row.created_at);
  const left = Math.max(0, Math.ceil((new Date(row.expires_at).getTime() - Date.now()) / 60000));
  const dist = userPosition ? Math.round(distanceMeters(userPosition[0], userPosition[1], row.lat, row.lng)) : null;
  const disableDisabled = dist !== null && dist > cfg.MAX_DISABLE_DISTANCE_METERS;
  return `
    <p class="popupTitle">Parcheggio libero</p>
    <p class="popupMeta">Segnalato ${min} min fa · scade tra ${left} min${dist !== null ? ` · distanza ${dist} m` : ""}</p>
    ${row.nota ? `<p class="popupMeta">${escapeHtml(row.nota)}</p>` : ""}
    <button class="popupBtn red" onclick="markOccupied('${row.id}')" ${disableDisabled ? "disabled" : ""}>Non è più libero / Ho parcheggiato qui</button>
    ${disableDisabled ? `<p class="popupMeta">Devi essere entro ${cfg.MAX_DISABLE_DISTANCE_METERS} m per disattivarlo.</p>` : ""}
  `;
}

window.markOccupied = async function(id) {
  const row = db ? null : localRows.find(r => r.id === id);
  const now = new Date().toISOString();
  if (db) {
    const { error } = await db.from("parcheggi").update({ stato: "occupato", occupied_at: now }).eq("id", id);
    if (error) return showMessage("Errore aggiornamento: " + error.message);
  } else if (row) {
    row.stato = "occupato";
    row.occupied_at = now;
    saveLocal();
  }
  showMessage("Segnalazione disattivata.");
  await loadParkings();
};

function subscribeRealtime() {
  if (!db) return;
  db.channel("parcheggi_changes")
    .on("postgres_changes", { event: "*", schema: "public", table: "parcheggi" }, () => loadParkings())
    .subscribe();
}

function refreshMarkerAges() {
  for (const marker of markers.values()) {
    if (marker.options.parkingRow) marker.setIcon(makeIcon(marker.options.parkingRow));
  }
  loadParkings();
}

function isOld(row) {
  return minutesAgo(row.created_at) >= cfg.OLD_AFTER_MINUTES;
}

function isExpired(row) {
  return row.expires_at && new Date(row.expires_at).getTime() < Date.now();
}

function minutesAgo(date) {
  return Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 60000));
}

function distanceMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = x => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function escapeHtml(text) {
  return String(text).replace(/[&<>'"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","'":"&#39;","\"":"&quot;"}[c]));
}

function showMessage(message) {
  toast.textContent = message;
  toast.classList.remove("hidden");
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => toast.classList.add("hidden"), 3200);
}

function saveLocal() {
  localStorage.setItem("parking_rows_v1", JSON.stringify(localRows));
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("service-worker.js").catch(() => {});
}

init();
