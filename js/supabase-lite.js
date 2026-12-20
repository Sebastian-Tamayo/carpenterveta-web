const SESSION_KEY = "crealo-taller-session";

const state = {
  url: "",
  anonKey: "",
  bucketLeads: "crealo-leads",
  bucketPortfolio: "crealo-portfolio",
};

function cleanUrl(value) {
  return String(value || "").replace(/\/$/, "");
}

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function writeSession(session) {
  if (!session) sessionStorage.removeItem(SESSION_KEY);
  else sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

function authHeaders(extra = {}, useSession = false) {
  const session = useSession ? readSession() : null;
  const token = session?.access_token || state.anonKey;
  return {
    apikey: state.anonKey,
    Authorization: `Bearer ${token}`,
    ...extra,
  };
}

async function request(path, options = {}) {
  if (!isSupabaseEnabled()) return null;
  try {
    const response = await fetch(`${state.url}${path}`, options);
    if (!response.ok) return null;
    if (response.status === 204) return true;
    const text = await response.text();
    if (!text) return true;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  } catch {
    return null;
  }
}

export function initSupabaseConfig(supabase = {}) {
  state.url = cleanUrl(supabase.url);
  state.anonKey = String(supabase.anonKey || "").trim();
  state.bucketLeads = supabase.bucketLeads || "crealo-leads";
  state.bucketPortfolio = supabase.bucketPortfolio || "crealo-portfolio";
  return isSupabaseEnabled();
}

export function isSupabaseEnabled() {
  return Boolean(state.url && state.anonKey);
}

export function getSupabaseBuckets() {
  return { leads: state.bucketLeads, portfolio: state.bucketPortfolio };
}

function loadImageSource(source) {
  return new Promise((resolve, reject) => {
    if (source instanceof HTMLCanvasElement || source instanceof HTMLImageElement || source instanceof ImageBitmap) {
      resolve(source);
      return;
    }
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve(image);
    image.onerror = reject;
    if (source instanceof Blob) image.src = URL.createObjectURL(source);
    else image.src = String(source || "");
  });
}

export async function canvasToWebpBlob(source, maxSide = 1600, quality = 0.82) {
  if (!source) return null;
  try {
    const image = await loadImageSource(source);
    const width = image.width || image.naturalWidth || 1;
    const height = image.height || image.naturalHeight || 1;
    const scale = Math.min(1, maxSide / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    if (source instanceof Blob && image.src?.startsWith("blob:")) URL.revokeObjectURL(image.src);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/webp", quality));
  } catch {
    return null;
  }
}

export async function uploadStorageObject(bucket, path, blob) {
  if (!isSupabaseEnabled() || !bucket || !path || !blob) return null;
  const contentType = blob.type || "image/webp";
  const uploaded = await request(`/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: authHeaders({
      "Content-Type": contentType,
    }, true),
    body: blob,
  });
  if (uploaded) return path;
  const replaced = await request(`/storage/v1/object/${bucket}/${path}`, {
    method: "POST",
    headers: authHeaders({
      "Content-Type": contentType,
      "x-upsert": "true",
    }, true),
    body: blob,
  });
  return replaced ? path : null;
}

export function getPublicStorageUrl(bucket, path) {
  if (!isSupabaseEnabled() || !bucket || !path) return "";
  return `${state.url}/storage/v1/object/public/${bucket}/${path}`;
}

export async function getSignedStorageUrl(bucket, path, expiresIn = 3600) {
  if (!isSupabaseEnabled() || !bucket || !path) return "";
  const data = await request(`/storage/v1/object/sign/${bucket}/${path}`, {
    method: "POST",
    headers: authHeaders({ "Content-Type": "application/json" }, true),
    body: JSON.stringify({ expiresIn }),
  });
  const signed = data?.signedURL || data?.signedUrl || "";
  if (!signed) return "";
  return signed.startsWith("http") ? signed : `${state.url}/storage/v1${signed}`;
}

const LEAD_COLUMNS = [
  "id",
  "codigo_corto",
  "categoria",
  "encaje",
  "ancho_cm",
  "alto_cm",
  "alto_menor_cm",
  "fondo_cm",
  "acabado_ext",
  "acabado_int",
  "frente",
  "tirador",
  "config_json",
  "share_url",
  "foto_hueco_path",
  "lamina_path",
  "quiere_ia",
  "consentimiento_rgpd",
  "cliente_nombre",
  "cliente_telefono",
  "cliente_zona",
  "estado",
  "notas_taller",
];

const PORTFOLIO_COLUMNS =
  "id,tipo,titulo,categoria,acabado,medidas,imagen_despues_url,imagen_antes_url,reel_url,visible,orden";

export async function insertLeadRecord(record = {}) {
  if (!isSupabaseEnabled()) return null;
  const id = record.id || crypto.randomUUID();
  const payload = { id };
  LEAD_COLUMNS.forEach((column) => {
    if (column !== "id" && record[column] !== undefined) payload[column] = record[column];
  });
  const result = await request("/rest/v1/solicitudes_taller", {
    method: "POST",
    headers: authHeaders({
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    }),
    body: JSON.stringify(payload),
  });
  return result ? id : null;
}

export async function fetchPublicPortfolio() {
  if (!isSupabaseEnabled()) return [];
  const rows = await request(`/rest/v1/portafolio_obras?select=${PORTFOLIO_COLUMNS}`, {
    headers: authHeaders(),
  });
  if (!Array.isArray(rows)) return [];
  return rows.filter((row) => row && row.visible !== false);
}

export async function listLeadRecords() {
  if (!isSupabaseEnabled() || !readSession()?.access_token) return [];
  const rows = await request("/rest/v1/solicitudes_taller?select=*&order=created_at.desc", {
    headers: authHeaders({}, true),
  });
  return Array.isArray(rows) ? rows : [];
}

export async function fetchLeadRecord(id) {
  if (!isSupabaseEnabled() || !id || !readSession()?.access_token) return null;
  const rows = await request(`/rest/v1/solicitudes_taller?id=eq.${encodeURIComponent(id)}&select=*`, {
    headers: authHeaders({}, true),
  });
  return Array.isArray(rows) ? rows[0] || null : null;
}

export async function adminUpdateLead(id, patch = {}) {
  if (!isSupabaseEnabled() || !id || !readSession()?.access_token) return null;
  const result = await request(`/rest/v1/solicitudes_taller?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders({
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    }, true),
    body: JSON.stringify(patch),
  });
  return result ? true : null;
}

export async function listAdminPortfolio() {
  if (!isSupabaseEnabled() || !readSession()?.access_token) return [];
  const rows = await request("/rest/v1/portafolio_obras?select=*&order=created_at.desc", {
    headers: authHeaders({}, true),
  });
  return Array.isArray(rows) ? rows : [];
}

export async function insertPortfolioRecord(record = {}) {
  if (!isSupabaseEnabled() || !readSession()?.access_token) return null;
  const result = await request("/rest/v1/portafolio_obras", {
    method: "POST",
    headers: authHeaders({
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    }, true),
    body: JSON.stringify(record),
  });
  return result ? true : null;
}

export async function updatePortfolioRecord(id, patch = {}) {
  if (!isSupabaseEnabled() || !id || !readSession()?.access_token) return null;
  const result = await request(`/rest/v1/portafolio_obras?id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: authHeaders({
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    }, true),
    body: JSON.stringify(patch),
  });
  return result ? true : null;
}

export async function deletePortfolioRecord(id) {
  if (!isSupabaseEnabled() || !id || !readSession()?.access_token) return null;
  const result = await request(`/rest/v1/portafolio_obras?id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders({ Prefer: "return=minimal" }, true),
  });
  return result ? true : null;
}

export async function loginAdmin(email, password) {
  if (!isSupabaseEnabled()) return null;
  const data = await request("/auth/v1/token?grant_type=password", {
    method: "POST",
    headers: {
      apikey: state.anonKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });
  if (!data?.access_token) return null;
  writeSession({
    access_token: data.access_token,
    refresh_token: data.refresh_token || "",
    email: data.user?.email || email,
  });
  return getAdminSession();
}

export async function logoutAdmin() {
  const session = readSession();
  if (isSupabaseEnabled() && session?.access_token) {
    await request("/auth/v1/logout", {
      method: "POST",
      headers: authHeaders({}, true),
    });
  }
  writeSession(null);
  return true;
}

export function getAdminSession() {
  return readSession();
}
