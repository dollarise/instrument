const env = (name) => Bun.env[name] || "";
const EXPECTED_CHANNEL_ID = "UCMCGxDr4kJg-YyXhF4V5rCQ";
const YOUTUBE_UPLOAD_SCOPE = "https://www.googleapis.com/auth/youtube.upload";
const YOUTUBE_PLAYLIST_WRITE_SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
const CHUNK_SIZE = 8 * 1024 * 1024;

const corsHeaders = () => ({
  "Access-Control-Allow-Origin": env("APP_ORIGIN") || "https://kbmusik.web.id",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Vary": "Origin"
});
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { ...corsHeaders(), "Content-Type": "application/json", "Cache-Control": "no-store" }
});
const encoder = new TextEncoder();
const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const unb64u = (value) => Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - value.length % 4) % 4)), (ch) => ch.charCodeAt(0));

function config() {
  const required = [
    "SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GOOGLE_OAUTH_CLIENT_ID",
    "GOOGLE_OAUTH_CLIENT_SECRET", "YOUTUBE_STATE_SECRET",
    "YOUTUBE_TOKEN_ENCRYPTION_KEY", "YOUTUBE_OAUTH_REDIRECT_URI"
  ];
  const missing = required.filter((key) => !env(key));
  if (missing.length) throw new Error("Konfigurasi OAuth belum lengkap: " + missing.join(", "));
  return {
    url: env("SUPABASE_URL").replace(/\/$/, ""),
    serviceKey: env("SUPABASE_SERVICE_ROLE_KEY"),
    clientId: env("GOOGLE_OAUTH_CLIENT_ID"),
    clientSecret: env("GOOGLE_OAUTH_CLIENT_SECRET"),
    stateSecret: env("YOUTUBE_STATE_SECRET"),
    encryptionKey: env("YOUTUBE_TOKEN_ENCRYPTION_KEY"),
    redirectUri: env("YOUTUBE_OAUTH_REDIRECT_URI"),
    origin: env("APP_ORIGIN") || "https://kbmusik.web.id"
  };
}
async function authenticate(req, c) {
  const header = req.headers.get("authorization") || "";
  if (!header.startsWith("Bearer ")) return null;
  const response = await fetch(c.url + "/auth/v1/user", {
    headers: { apikey: c.serviceKey, authorization: header }
  });
  if (!response.ok) return null;
  const user = await response.json();
  return user.id || null;
}
async function sign(payload, secret) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(payload))));
}
async function validState(state, c) {
  const parts = state.split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = await sign(parts[0], c.stateSecret);
  const a = encoder.encode(parts[1]);
  const b = encoder.encode(expected);
  if (a.length !== b.length) return null;
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  if (difference !== 0) return null;
  let data;
  try { data = JSON.parse(new TextDecoder().decode(unb64u(parts[0]))); } catch { return null; }
  const now = Math.floor(Date.now() / 1000);
  if (!data.uid || !data.nonce || !Number.isFinite(data.exp) || data.exp < now || data.exp > now + 700) return null;
  return data;
}
async function encryptToken(token, keyText) {
  const raw = Uint8Array.from(atob(keyText), (ch) => ch.charCodeAt(0));
  if (raw.length !== 32) throw new Error("YOUTUBE_TOKEN_ENCRYPTION_KEY harus base64 dari 32 byte.");
  const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(token));
  return { iv: b64u(iv), ciphertext: b64u(new Uint8Array(cipher)) };
}
async function decryptToken(ciphertext, ivText, keyText) {
  const raw = Uint8Array.from(atob(keyText), (ch) => ch.charCodeAt(0));
  if (raw.length !== 32) throw new Error("Kunci enkripsi token YouTube tidak valid.");
  const key = await crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["decrypt"]);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64u(ivText) }, key, unb64u(ciphertext));
  return new TextDecoder().decode(plain);
}
async function refreshGoogleAccessToken(clientId, clientSecret, refreshToken) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    })
  });
  const data = await response.json();
  if (!response.ok || !data.access_token) {
    throw new Error("Google gagal memperbarui token akses (HTTP " + response.status + "): " + JSON.stringify(data).slice(0, 800));
  }
  return data.access_token;
}
async function dbUpsert(c, row) {
  const response = await fetch(c.url + "/rest/v1/youtube_connections?on_conflict=user_id", {
    method: "POST",
    headers: {
      apikey: c.serviceKey,
      authorization: "Bearer " + c.serviceKey,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify(row)
  });
  if (!response.ok) throw new Error("Gagal menyimpan koneksi YouTube (HTTP " + response.status + ").");
}
async function connectionStatus(uid, c) {
  const query = new URLSearchParams({
    select: "channel_id,channel_title,granted_scopes,connected_at,updated_at",
    user_id: "eq." + uid,
    limit: "1"
  });
  const response = await fetch(c.url + "/rest/v1/youtube_connections?" + query, {
    headers: { apikey: c.serviceKey, authorization: "Bearer " + c.serviceKey }
  });
  if (!response.ok) throw new Error("Gagal membaca status koneksi.");
  const rows = await response.json();
  const row = rows[0];
  return row ? {
    connected: true,
    channel_id: row.channel_id,
    channel_title: row.channel_title,
    granted_scopes: row.granted_scopes,
    connected_at: row.connected_at
  } : { connected: false };
}
async function readProduction(c, uid, productionId) {
  const query = new URLSearchParams({
    select: "id,user_id,title,status,drive_file_id,metadata",
    id: "eq." + productionId,
    user_id: "eq." + uid,
    limit: "1"
  });
  const response = await fetch(c.url + "/rest/v1/productions?" + query, {
    headers: { apikey: c.serviceKey, authorization: "Bearer " + c.serviceKey }
  });
  if (!response.ok) throw new Error("Gagal membaca data video dari Supabase (HTTP " + response.status + ").");
  const rows = await response.json();
  if (!rows[0]) throw new Error("Video tidak ditemukan atau bukan milik akun ini.");
  return rows[0];
}
async function saveProductionMetadata(c, uid, productionId, metadata) {
  const query = new URLSearchParams({ id: "eq." + productionId, user_id: "eq." + uid });
  const response = await fetch(c.url + "/rest/v1/productions?" + query, {
    method: "PATCH",
    headers: {
      apikey: c.serviceKey,
      authorization: "Bearer " + c.serviceKey,
      "Content-Type": "application/json",
      Prefer: "return=representation"
    },
    body: JSON.stringify({ metadata, updated_at: new Date().toISOString() })
  });
  if (!response.ok) throw new Error("Gagal menyimpan status publikasi ke Supabase (HTTP " + response.status + "): " + (await response.text()).slice(0, 800));
  const rows = await response.json();
  if (!rows.length) throw new Error("Status publikasi tidak tersimpan pada baris produksi.");
}

async function readProductionForDeletion(c, uid, productionId) {
  const query = new URLSearchParams({
    select: "id,user_id,title,status,drive_file_id,audio_path,background_video_path,rendered_video_path,metadata",
    id: "eq." + productionId,
    user_id: "eq." + uid,
    limit: "1"
  });
  const response = await fetch(c.url + "/rest/v1/productions?" + query, {
    headers: { apikey: c.serviceKey, authorization: "Bearer " + c.serviceKey }
  });
  if (!response.ok) throw new Error("Gagal membaca data produksi sebelum penghapusan (HTTP " + response.status + ").");
  const rows = await response.json();
  if (!rows[0]) throw new Error("Data produksi tidak ditemukan atau bukan milik akun ini.");
  return rows[0];
}
async function removeStorageProductionPrefix(c, bucket, prefix) {
  const paths = [];
  async function collect(currentPrefix, depth) {
    if (depth > 8) throw new Error("Struktur folder Storage terlalu dalam untuk dibersihkan dengan aman.");
    let offset = 0;
    while (true) {
      const response = await fetch(c.url + "/storage/v1/object/list/" + encodeURIComponent(bucket), {
        method: "POST",
        headers: {
          apikey: c.serviceKey,
          authorization: "Bearer " + c.serviceKey,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ prefix: currentPrefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } })
      });
      if (!response.ok) throw new Error("Gagal membaca daftar file Storage " + bucket + " (HTTP " + response.status + ").");
      const items = await response.json();
      if (!Array.isArray(items)) throw new Error("Respons daftar file Storage " + bucket + " tidak valid.");
      for (const item of items) {
        if (!item || typeof item.name !== "string" || !item.name) continue;
        if (!item.id) await collect(currentPrefix + "/" + item.name, depth + 1);
        else paths.push(currentPrefix + "/" + item.name);
      }
      if (items.length < 1000) break;
      offset += items.length;
    }
  }
  await collect(prefix, 0);
  for (let index = 0; index < paths.length; index += 100) {
    const response = await fetch(c.url + "/storage/v1/object/" + encodeURIComponent(bucket), {
      method: "DELETE",
      headers: {
        apikey: c.serviceKey,
        authorization: "Bearer " + c.serviceKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ prefixes: paths.slice(index, index + 100) })
    });
    if (!response.ok) throw new Error("Gagal menghapus aset Storage " + bucket + " (HTTP " + response.status + ").");
  }
  return { count: paths.length };
}
async function deleteProductionRow(c, uid, productionId) {
  const query = new URLSearchParams({ id: "eq." + productionId, user_id: "eq." + uid });
  const response = await fetch(c.url + "/rest/v1/productions?" + query, {
    method: "DELETE",
    headers: {
      apikey: c.serviceKey,
      authorization: "Bearer " + c.serviceKey,
      Prefer: "return=representation"
    }
  });
  if (!response.ok) throw new Error("Gagal menghapus baris produksi Supabase (HTTP " + response.status + ").");
  const rows = await response.json();
  return Array.isArray(rows) ? rows.length : 0;
}
async function getYoutubeAccessForUser(c, uid, requirePlaylistWrite = false) {
  const query = new URLSearchParams({
    select: "channel_id,encrypted_refresh_token,token_iv,granted_scopes",
    user_id: "eq." + uid,
    limit: "1"
  });
  const response = await fetch(c.url + "/rest/v1/youtube_connections?" + query, {
    headers: { apikey: c.serviceKey, authorization: "Bearer " + c.serviceKey }
  });
  if (!response.ok) throw new Error("Gagal membaca koneksi YouTube (HTTP " + response.status + ").");
  const rows = await response.json();
  const row = rows[0];
  if (!row) throw new Error("Channel YouTube belum terhubung.");
  if (row.channel_id !== EXPECTED_CHANNEL_ID) throw new Error("Koneksi bukan channel Stillora Ambient yang dituju.");
  if (!(row.granted_scopes || []).includes(YOUTUBE_UPLOAD_SCOPE)) throw new Error("Izin YouTube upload belum diberikan. Hubungkan ulang channel.");
  if (requirePlaylistWrite && !(row.granted_scopes || []).includes(YOUTUBE_PLAYLIST_WRITE_SCOPE)) throw new Error("Izin pengelolaan playlist YouTube belum diberikan. Hubungkan ulang channel untuk mengaktifkan pemilihan playlist otomatis.");
  const refreshToken = await decryptToken(row.encrypted_refresh_token, row.token_iv, c.encryptionKey);
  const access = await refreshGoogleAccessToken(c.clientId, c.clientSecret, refreshToken);
  return { access, channelId: row.channel_id };
}
const PLAYLIST_TOPICS = [
  { key: "rain", terms: ["rain", "rainy", "rainfall", "storm", "drizzle", "downpour", "thunder"], weight: 5 },
  { key: "forest", terms: ["forest", "pine", "woods", "woodland", "nature", "trees", "birdsong"], weight: 5 },
  { key: "ocean", terms: ["ocean", "sea", "seaside", "shore", "coast", "waves", "wave"], weight: 5 },
  { key: "fire", terms: ["fireplace", "fire", "campfire", "crackling"], weight: 5 },
  { key: "sleep", terms: ["sleep", "sleeping", "slumber", "bedtime", "rest", "dream"], weight: 3 },
  { key: "meditation", terms: ["meditation", "meditative", "mindfulness", "zen", "yoga", "breathing"], weight: 4 },
  { key: "focus", terms: ["focus", "study", "studying", "reading", "concentration", "work"], weight: 4 },
  { key: "night", terms: ["night", "midnight", "moonlit", "moonlight", "evening"], weight: 1 }
];
function wordSet(value) {
  return new Set(String(value || "").toLowerCase().normalize("NFKD").replace(/[\\u0300-\\u036f]/g, "").match(/[a-z0-9]+/g) || []);
}
function scorePlaylist(videoText, playlist) {
  const source = wordSet(videoText);
  const title = String(playlist.snippet && playlist.snippet.title || "");
  const description = String(playlist.snippet && playlist.snippet.description || "");
  const titleWords = wordSet(title);
  const allWords = wordSet(title + " " + description);
  let score = 0;
  const topics = [];
  for (const group of PLAYLIST_TOPICS) {
    const inVideo = group.terms.some((term) => source.has(term));
    const inTitle = group.terms.some((term) => titleWords.has(term));
    const inDescription = group.terms.some((term) => allWords.has(term));
    if (inVideo && inTitle) { score += group.weight; topics.push(group.key); }
    else if (inVideo && inDescription) { score += group.weight * 0.65; topics.push(group.key); }
  }
  const ignored = new Set(["stillora", "ambient", "music", "sound", "sounds", "soundscape", "relaxing", "relaxation", "peaceful", "calming", "the", "and", "for", "with", "hour", "hours"]);
  for (const word of titleWords) if (word.length >= 4 && !ignored.has(word) && source.has(word)) score += 0.75;
  return { score, topics };
}
async function addVideoToBestPlaylist(accessToken, production, videoId) {
  const metadata = production.metadata || {};
  const draft = metadata.youtube_draft || {};
  const tracks = Array.isArray(metadata.audio_tracks) ? metadata.audio_tracks : [];
  const trackNames = tracks.map((track) => typeof track.path === "string" ? track.path.split("/").pop().replace(/\\.[^.]+$/, "").replace(/[-_]+/g, " ") : "").join(" ");
  const videoText = [draft.title, draft.description, Array.isArray(draft.tags) ? draft.tags.join(" ") : draft.tags, production.title, trackNames].filter(Boolean).join(" ");
  const playlists = [];
  let pageToken = "";
  do {
    const params = new URLSearchParams({ part: "snippet", mine: "true", maxResults: "50" });
    if (pageToken) params.set("pageToken", pageToken);
    const response = await fetch("https://www.googleapis.com/youtube/v3/playlists?" + params, { headers: { authorization: "Bearer " + accessToken } });
    const body = await response.json();
    if (!response.ok) throw new Error("Gagal membaca playlist channel (HTTP " + response.status + "): " + JSON.stringify(body).slice(0, 700));
    playlists.push(...(Array.isArray(body.items) ? body.items : []));
    pageToken = body.nextPageToken || "";
  } while (pageToken && playlists.length < 500);
  if (!playlists.length) return { status: "no_match", reason: "channel_has_no_playlists" };
  const ranked = playlists.map((playlist) => ({ playlist, ...scorePlaylist(videoText, playlist) })).sort((a, b) => b.score - a.score);
  if (!ranked.length || ranked[0].score < 3) return { status: "no_match", reason: "no_relevant_existing_playlist" };
  if (ranked.length > 1 && ranked[0].score - ranked[1].score < 1) return { status: "no_match", reason: "ambiguous_playlist_match" };
  const selected = ranked[0].playlist;
  const response = await fetch("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet", {
    method: "POST",
    headers: { authorization: "Bearer " + accessToken, "Content-Type": "application/json" },
    body: JSON.stringify({ snippet: { playlistId: selected.id, resourceId: { kind: "youtube#video", videoId } } })
  });
  const body = await response.json();
  if (response.status === 409 && JSON.stringify(body).includes("videoAlreadyInPlaylist")) {
    return { status: "already_in_playlist", playlist_id: selected.id, playlist_title: selected.snippet && selected.snippet.title || "" };
  }
  if (!response.ok) throw new Error("Gagal memasukkan video ke playlist (HTTP " + response.status + "): " + JSON.stringify(body).slice(0, 900));
  return { status: "added", playlist_id: selected.id, playlist_title: selected.snippet && selected.snippet.title || "", matched_topics: ranked[0].topics };
}
function concatBytes(parts) {
  let size = 0;
  for (const part of parts) size += part.length;
  const result = new Uint8Array(size);
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
async function setYoutubeThumbnail(c, uid, productionId, videoId, thumbnailPath, accessToken) {
  if (!thumbnailPath || !thumbnailPath.startsWith(uid + "/" + productionId + "/thumbnail.")) {
    throw new Error("Path thumbnail tidak sesuai dengan pemilik video.");
  }
  const extension = thumbnailPath.split(".").pop().toLowerCase();
  const mime = extension === "jpg" || extension === "jpeg" ? "image/jpeg" : extension === "png" ? "image/png" : "";
  if (!mime) throw new Error("YouTube menerima thumbnail JPG atau PNG. Ganti file WEBP dengan JPG/PNG.");
  const encodedPath = thumbnailPath.split("/").map(encodeURIComponent).join("/");
  const imageResponse = await fetch(c.url + "/storage/v1/object/instrument-thumbnails/" + encodedPath, {
    headers: { apikey: c.serviceKey, authorization: "Bearer " + c.serviceKey }
  });
  if (!imageResponse.ok) throw new Error("Gagal mengambil thumbnail dari Supabase Storage (HTTP " + imageResponse.status + ").");
  const imageBytes = await imageResponse.arrayBuffer();
  if (imageBytes.byteLength < 4 || imageBytes.byteLength > 10 * 1024 * 1024) {
    throw new Error("Ukuran thumbnail tidak valid. Maksimal 10 MB.");
  }
  const response = await fetch("https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=" + encodeURIComponent(videoId), {
    method: "POST",
    headers: { authorization: "Bearer " + accessToken, "Content-Type": mime },
    body: imageBytes
  });
  const body = await response.json();
  if (!response.ok) throw new Error("YouTube gagal memasang thumbnail (HTTP " + response.status + "): " + JSON.stringify(body).slice(0, 1000));
  if (!Array.isArray(body.items) || !body.items.length) throw new Error("YouTube belum mengonfirmasi thumbnail terpasang.");
  return { status: "applied", thumbnail: body.items[0] };
}
async function uploadDriveVideoToYoutube(c, production, accessToken) {
  const driveClientId = env("DRIVE_GOOGLE_OAUTH_CLIENT_ID");
  const driveClientSecret = env("DRIVE_GOOGLE_OAUTH_CLIENT_SECRET");
  const driveRefresh = env("DRIVE_GOOGLE_OAUTH_REFRESH_TOKEN");
  if (!driveClientId || !driveClientSecret || !driveRefresh) {
    throw new Error("Kredensial Google Drive belum terhubung ke layanan upload YouTube.");
  }
  const driveAccess = await refreshGoogleAccessToken(driveClientId, driveClientSecret, driveRefresh);
  const fileId = production.drive_file_id;
  if (!fileId) throw new Error("File hasil render tidak memiliki ID Google Drive.");
  const fileMetaResponse = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?fields=id,name,mimeType,size", {
    headers: { authorization: "Bearer " + driveAccess }
  });
  const fileMeta = await fileMetaResponse.json();
  if (!fileMetaResponse.ok) {
    throw new Error("Gagal memeriksa file hasil render di Drive (HTTP " + fileMetaResponse.status + "): " + JSON.stringify(fileMeta).slice(0, 800));
  }
  const size = Number(fileMeta.size);
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error("Ukuran file hasil render di Drive tidak valid.");

  const metadata = production.metadata || {};
  const draft = metadata.youtube_draft || {};
  const title = String(draft.title || production.title || "Stillora Ambient").trim().slice(0, 100);
  if (!title) throw new Error("Judul YouTube belum diisi.");
  let description = String(draft.description || "").trim();
  const hashtags = String(draft.hashtags || "").trim();
  if (hashtags && !description.includes(hashtags)) description = (description ? description + "\n\n" : "") + hashtags;
  const tags = Array.isArray(draft.tags)
    ? draft.tags.filter((tag) => typeof tag === "string").slice(0, 500)
    : String(draft.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean).slice(0, 500);
  const categoryMap = { Music: "10", Entertainment: "24", "People & Blogs": "22" };
  const categoryId = categoryMap[String(draft.category || "Music")] || "10";
  const privacy = ["private", "unlisted", "public"].includes(draft.visibility) ? draft.visibility : "private";
  const snippet = { title, description, tags, categoryId };
  if (draft.language) snippet.defaultLanguage = String(draft.language).toLowerCase().startsWith("ind") ? "id" : "en";
  const status = { privacyStatus: privacy, selfDeclaredMadeForKids: draft.audience === "made_for_kids" };
  if (draft.publish_at) {
    const publishAt = new Date(draft.publish_at);
    if (Number.isNaN(publishAt.getTime()) || publishAt.getTime() <= Date.now()) {
      throw new Error("Jadwal tayang harus berupa waktu masa depan yang valid. Upload dihentikan agar video tidak terbit langsung tanpa sengaja.");
    }
    status.privacyStatus = "private";
    status.publishAt = publishAt.toISOString();
  }
  const session = await fetch("https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status", {
    method: "POST",
    headers: {
      authorization: "Bearer " + accessToken,
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "video/mp4",
      "X-Upload-Content-Length": String(size)
    },
    body: JSON.stringify({ snippet, status })
  });
  if (!session.ok) throw new Error("YouTube gagal membuat sesi upload video (HTTP " + session.status + "): " + (await session.text()).slice(0, 1200));
  const uploadUrl = session.headers.get("Location");
  if (!uploadUrl) throw new Error("YouTube tidak mengembalikan URL upload resumable.");

  const download = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media", {
    headers: { authorization: "Bearer " + driveAccess }
  });
  if (!download.ok || !download.body) throw new Error("Gagal mengunduh video dari Drive (HTTP " + download.status + ").");
  const reader = download.body.getReader();
  let pending = new Uint8Array(0);
  let uploaded = 0;
  let videoResult = null;
  async function sendChunk(chunk) {
    const start = uploaded;
    const end = start + chunk.length - 1;
    const response = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        authorization: "Bearer " + accessToken,
        "Content-Type": "video/mp4",
        "Content-Length": String(chunk.length),
        "Content-Range": "bytes " + start + "-" + end + "/" + size
      },
      body: chunk
    });
    if (response.status === 308) {
      const range = response.headers.get("Range") || "";
      const match = range.match(/bytes=0-(\d+)/);
      uploaded = match ? Number(match[1]) + 1 : end + 1;
      return;
    }
    if (response.status === 200 || response.status === 201) {
      videoResult = await response.json();
      uploaded = end + 1;
      return;
    }
    throw new Error("Upload video ke YouTube gagal pada byte " + start + " (HTTP " + response.status + "): " + (await response.text()).slice(0, 1000));
  }
  while (true) {
    const item = await reader.read();
    if (item.value && item.value.length) {
      const combined = pending.length ? concatBytes([pending, item.value]) : item.value;
      let offset = 0;
      while (combined.length - offset >= CHUNK_SIZE) {
        const chunk = combined.slice(offset, offset + CHUNK_SIZE);
        await sendChunk(chunk);
        offset += CHUNK_SIZE;
      }
      pending = combined.slice(offset);
    }
    if (item.done) break;
  }
  if (pending.length) await sendChunk(pending);
  if (uploaded !== size || !videoResult || !videoResult.id) {
    throw new Error("Upload video belum selesai. Byte terkirim " + uploaded + " dari " + size + ".");
  }
  return {
    videoId: String(videoResult.id),
    title: String(videoResult.snippet && videoResult.snippet.title || title),
    privacyStatus: String(videoResult.status && videoResult.status.privacyStatus || privacy),
    publishAt: videoResult.status && videoResult.status.publishAt ? String(videoResult.status.publishAt) : null,
    fileSize: size
  };
}
async function saveYoutubeArchive(c, row) {
  const query = new URLSearchParams({ on_conflict: "user_id,youtube_video_id" });
  const response = await fetch(c.url + "/rest/v1/youtube_archives?" + query, {
    method: "POST",
    headers: {
      apikey: c.serviceKey,
      authorization: "Bearer " + c.serviceKey,
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=minimal"
    },
    body: JSON.stringify(row)
  });
  if (!response.ok) {
    throw new Error("Gagal menyimpan arsip YouTube (HTTP " + response.status + "): " + (await response.text()).slice(0, 800));
  }
}
async function runYoutubeUpload(c, uid, productionId, production) {
  const metadata = { ...(production.metadata || {}) };
  try {
    const auth = await getYoutubeAccessForUser(c, uid, true);
    const uploaded = await uploadDriveVideoToYoutube(c, production, auth.access);
    let playlistStatus = { status: "pending" };
    try {
      playlistStatus = await addVideoToBestPlaylist(auth.access, production, uploaded.videoId);
    } catch (playlistError) {
      playlistStatus = { status: "failed", error: playlistError instanceof Error ? playlistError.message : String(playlistError) };
      console.error("Automatic playlist assignment failed", productionId, playlistStatus.error);
    }
    let thumbnailStatus = { status: "not_selected" };
    const thumbnailPath = metadata.youtube_draft && metadata.youtube_draft.thumbnail_path;
    if (thumbnailPath) {
      try {
        thumbnailStatus = await setYoutubeThumbnail(c, uid, productionId, uploaded.videoId, thumbnailPath, auth.access);
      } catch (error) {
        thumbnailStatus = { status: "failed", error: error instanceof Error ? error.message : String(error) };
      }
    }
    metadata.youtube_upload = {
      status: "uploaded",
      video_id: uploaded.videoId,
      video_url: "https://www.youtube.com/watch?v=" + uploaded.videoId,
      title: uploaded.title,
      privacy_status: uploaded.privacyStatus,
      scheduled_publish_at: uploaded.publishAt,
      file_size_bytes: uploaded.fileSize,
      uploaded_at: new Date().toISOString(),
      thumbnail_status: thumbnailStatus.status,
      thumbnail_error: thumbnailStatus.error || null,
      playlist_status: playlistStatus.status,
      playlist_id: playlistStatus.playlist_id || null,
      playlist_title: playlistStatus.playlist_title || null,
      playlist_reason: playlistStatus.reason || null,
      playlist_error: playlistStatus.error || null
    };
    metadata.youtube_upload.archive_status = "pending";
    await saveProductionMetadata(c, uid, productionId, metadata);
    const draft = metadata.youtube_draft || {};
    const archiveDescription = String(draft.description || "").trim();
    const archiveTags = Array.isArray(draft.tags)
      ? draft.tags.filter((tag) => typeof tag === "string")
      : String(draft.tags || "").split(",").map((tag) => tag.trim()).filter(Boolean);
    try {
      await saveYoutubeArchive(c, {
        user_id: uid,
        production_id: productionId,
        youtube_video_id: uploaded.videoId,
        youtube_url: "https://www.youtube.com/watch?v=" + uploaded.videoId,
        title: uploaded.title,
        description: archiveDescription,
        tags: archiveTags,
        uploaded_at: metadata.youtube_upload.uploaded_at
      });
      metadata.youtube_upload.archive_status = "saved";
      metadata.youtube_upload.archive_saved_at = new Date().toISOString();
      await saveProductionMetadata(c, uid, productionId, metadata);
      console.log("YouTube archive saved", productionId, uploaded.videoId);
    } catch (archiveError) {
      metadata.youtube_upload.archive_status = "failed";
      metadata.youtube_upload.archive_error = archiveError instanceof Error ? archiveError.message : String(archiveError);
      try { await saveProductionMetadata(c, uid, productionId, metadata); }
      catch (saveError) { console.error("Could not save archive failure status", saveError instanceof Error ? saveError.message : "unknown"); }
      console.error("YouTube archive save failed", productionId, archiveError instanceof Error ? archiveError.message : "unknown error");
    }
    console.log("YouTube upload completed", productionId, uploaded.videoId, "thumbnail", thumbnailStatus.status);
  } catch (error) {
    metadata.youtube_upload = {
      status: "failed",
      error: error instanceof Error ? error.message : String(error),
      failed_at: new Date().toISOString()
    };
    try { await saveProductionMetadata(c, uid, productionId, metadata); }
    catch (saveError) { console.error("Could not save YouTube upload failure", saveError instanceof Error ? saveError.message : "unknown"); }
    console.error("YouTube upload failed", productionId, error instanceof Error ? error.message : "unknown error");
  }
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function html(title, message, ok) {
  const mark = ok ? "✓" : "!";
  const content = '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' +
    escapeHtml(title) + '</title><body style="margin:0;background:#0d1420;color:#edf2f7;font:16px system-ui;display:grid;min-height:100vh;place-items:center"><main style="max-width:520px;padding:36px;text-align:center"><div style="font-size:42px">' +
    mark + '</div><h1>' + escapeHtml(title) + '</h1><p style="line-height:1.7;color:#b8c2d1">' + escapeHtml(message) +
    '</p><p style="color:#8793a5">Anda dapat menutup halaman ini dan kembali ke Instrument Studio.</p></main></body></html>';
  return new Response(content, { status: ok ? 200 : 400, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

Bun.serve({
  port: Number(env("PORT") || 3000),
  hostname: "0.0.0.0",
  async fetch(req) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders() });
    const url = new URL(req.url);
    try {
      if (url.pathname === "/health") return json({ ok: true, service: "youtube-oauth", version: "youtube-upload-v1" });
      const c = config();

      if (url.pathname === "/youtube/connect" && req.method === "POST") {
        const uid = await authenticate(req, c);
        if (!uid) return json({ error: "Sesi Instrument Studio tidak valid. Silakan masuk kembali." }, 401);
        const exp = Math.floor(Date.now() / 1000) + 600;
        const payload = b64u(encoder.encode(JSON.stringify({
          uid, nonce: b64u(crypto.getRandomValues(new Uint8Array(24))), exp
        })));
        const state = payload + "." + await sign(payload, c.stateSecret);
        const scope = [
          "openid", "email", "profile",
          "https://www.googleapis.com/auth/youtube.upload",
          "https://www.googleapis.com/auth/youtube.readonly",
          "https://www.googleapis.com/auth/youtube.force-ssl"
        ].join(" ");
        const auth = new URL("https://accounts.google.com/o/oauth2/v2/auth");
        auth.search = new URLSearchParams({
          client_id: c.clientId,
          redirect_uri: c.redirectUri,
          response_type: "code",
          scope,
          access_type: "offline",
          prompt: "consent",
          include_granted_scopes: "false",
          state
        }).toString();
        return json({ authorization_url: auth.toString(), expires_in: 600 });
      }

      if (url.pathname === "/youtube/status" && req.method === "GET") {
        const uid = await authenticate(req, c);
        if (!uid) return json({ error: "Sesi Instrument Studio tidak valid." }, 401);
        return json(await connectionStatus(uid, c));
      }

      if (url.pathname === "/youtube/upload" && req.method === "POST") {
        const uid = await authenticate(req, c);
        if (!uid) return json({ error: "Sesi Instrument Studio tidak valid." }, 401);
        const body = await req.json();
        const productionId = String(body.production_id || "");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productionId)) {
          return json({ error: "ID produksi tidak valid." }, 400);
        }
        const production = await readProduction(c, uid, productionId);
        if (production.status !== "rendered" || !production.drive_file_id) {
          return json({ error: "Video belum selesai dirender atau file Drive tidak tersedia." }, 409);
        }
        if (production.metadata && production.metadata.test_duration_minutes) {
          return json({ error: "Video uji tidak boleh dikirim ke channel YouTube." }, 409);
        }
        const prior = production.metadata && production.metadata.youtube_upload;
        if (prior && prior.video_id) return json({ error: "Video ini sudah memiliki ID YouTube: " + prior.video_id, video_id: prior.video_id }, 409);
        if (prior && prior.status === "uploading") return json({ error: "Upload video ini masih berjalan. Jangan mulai upload kedua." }, 409);
        if (prior && prior.status === "failed") return json({ error: "Upload sebelumnya gagal dan dihentikan. Periksa penyebabnya sebelum meminta percobaan baru." }, 409);
        const metadata = {
          ...(production.metadata || {}),
          youtube_upload: { status: "uploading", started_at: new Date().toISOString() }
        };
        await saveProductionMetadata(c, uid, productionId, metadata);
        void runYoutubeUpload(c, uid, productionId, { ...production, metadata });
        return json({
          status: "uploading",
          production_id: productionId,
          message: "Upload dimulai di server. Jangan mengirim video ini lagi selama status masih berjalan."
        }, 202);
      }


      if (url.pathname === "/youtube/production/delete" && req.method === "POST") {
        const uid = await authenticate(req, c);
        if (!uid) return json({ error: "Sesi Instrument Studio tidak valid. Silakan masuk kembali." }, 401);
        const body = await req.json();
        const productionId = String(body.production_id || "");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productionId)) {
          return json({ error: "ID produksi tidak valid." }, 400);
        }
        try {
          const production = await readProductionForDeletion(c, uid, productionId);
          const upload = production.metadata && production.metadata.youtube_upload;
          if (!upload || upload.status !== "uploaded" || typeof upload.video_id !== "string" || !/^[A-Za-z0-9_-]{6,64}$/.test(upload.video_id)) {
            return json({ error: "Penghapusan hanya tersedia setelah YouTube mengonfirmasi upload berhasil dengan ID video yang valid. Video YouTube tidak akan dihapus oleh fitur ini." }, 409);
          }
          if (!production.drive_file_id) {
            return json({ error: "ID file Google Drive tidak ditemukan. Penghapusan dihentikan agar data tidak terhapus sebagian." }, 409);
          }
  
          const driveClientId = env("DRIVE_GOOGLE_OAUTH_CLIENT_ID");
          const driveClientSecret = env("DRIVE_GOOGLE_OAUTH_CLIENT_SECRET");
          const driveRefresh = env("DRIVE_GOOGLE_OAUTH_REFRESH_TOKEN");
          if (!driveClientId || !driveClientSecret || !driveRefresh) {
            return json({ error: "Kredensial Google Drive tidak tersedia. Tidak ada data yang dihapus." }, 503);
          }
          const driveAccess = await refreshGoogleAccessToken(driveClientId, driveClientSecret, driveRefresh);
          const driveDelete = await fetch("https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(production.drive_file_id), {
            method: "DELETE",
            headers: { authorization: "Bearer " + driveAccess }
          });
          let driveFileAlreadyMissing = false;
          if (driveDelete.status === 404) {
            driveFileAlreadyMissing = true;
          } else if (!driveDelete.ok) {
            const detail = (await driveDelete.text()).slice(0, 500);
            throw new Error("Google Drive menolak penghapusan file (HTTP " + driveDelete.status + "): " + detail);
          }
  
          const prefix = uid + "/" + productionId;
          const storageResults = {};
          for (const bucket of ["instrument-audio", "instrument-background", "instrument-thumbnails"]) {
            storageResults[bucket] = await removeStorageProductionPrefix(c, bucket, prefix);
          }
  
          const productionRowsDeleted = await deleteProductionRow(c, uid, productionId);
          const storageObjectsDeleted = Object.values(storageResults).reduce((sum, item) => sum + item.count, 0);
          console.log("Production cleanup completed", productionId, upload.video_id, "drive", driveFileAlreadyMissing ? "already_missing" : "deleted", "storage", storageObjectsDeleted);
          return json({
            status: "deleted",
            production_id: productionId,
            youtube_video_id: upload.video_id,
            youtube_video_preserved: true,
            google_drive_file_deleted: !driveFileAlreadyMissing,
            google_drive_file_already_missing: driveFileAlreadyMissing,
            storage_objects_deleted: storageObjectsDeleted,
            youtube_history_preserved: true,
            production_rows_deleted: productionRowsDeleted,
            schedule_notes_preserved: true
          });
        } catch (error) {
          const detail = error instanceof Error ? error.message : String(error);
          console.error("Production cleanup failed", productionId, detail);
          return json({ error: "Penghapusan terhenti: " + detail + ". Jika file Google Drive sudah terhapus, tombol dapat dicoba lagi untuk melanjutkan pembersihan." }, 500);
        }
      }

      if (url.pathname === "/youtube/upload/status" && req.method === "GET") {
        const uid = await authenticate(req, c);
        if (!uid) return json({ error: "Sesi Instrument Studio tidak valid." }, 401);
        const productionId = url.searchParams.get("production_id") || "";
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productionId)) {
          return json({ error: "ID produksi tidak valid." }, 400);
        }
        const production = await readProduction(c, uid, productionId);
        return json({ youtube_upload: production.metadata && production.metadata.youtube_upload || { status: "not_started" } });
      }

      if (url.pathname === "/youtube/thumbnail/set" && req.method === "POST") {
        const uid = await authenticate(req, c);
        if (!uid) return json({ error: "Sesi Instrument Studio tidak valid." }, 401);
        const body = await req.json();
        const productionId = String(body.production_id || "");
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(productionId)) {
          return json({ error: "ID produksi tidak valid." }, 400);
        }
        const production = await readProduction(c, uid, productionId);
        const upload = production.metadata && production.metadata.youtube_upload;
        if (!upload || !upload.video_id || upload.status !== "uploaded") {
          return json({ error: "Video belum berhasil diunggah ke YouTube." }, 409);
        }
        const path = production.metadata && production.metadata.youtube_draft && production.metadata.youtube_draft.thumbnail_path;
        if (!path) return json({ error: "Thumbnail belum dipilih." }, 409);
        const auth = await getYoutubeAccessForUser(c, uid);
        const result = await setYoutubeThumbnail(c, uid, productionId, upload.video_id, path, auth.access);
        const metadata = {
          ...(production.metadata || {}),
          youtube_upload: {
            ...upload,
            thumbnail_status: "applied",
            thumbnail_error: null,
            thumbnail_applied_at: new Date().toISOString()
          }
        };
        await saveProductionMetadata(c, uid, productionId, metadata);
        return json({
          status: "applied",
          video_id: upload.video_id,
          video_url: upload.video_url,
          thumbnail: result.thumbnail
        });
      }

      if (url.pathname === "/youtube/callback" && req.method === "GET") {
        const code = url.searchParams.get("code") || "";
        const state = url.searchParams.get("state") || "";
        const oauthError = url.searchParams.get("error");
        if (oauthError) return html("Izin YouTube tidak diberikan", "Google tidak menyelesaikan persetujuan. Kembali ke Instrument Studio untuk mencoba lagi.", false);
        if (!code || !state) return html("Koneksi tidak lengkap", "Kode persetujuan atau state tidak ditemukan.", false);
        const stateData = await validState(state, c);
        if (!stateData) return html("Sesi koneksi kedaluwarsa", "Permintaan OAuth tidak valid atau sudah kedaluwarsa. Mulai lagi dari Instrument Studio.", false);
        const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({
            code,
            client_id: c.clientId,
            client_secret: c.clientSecret,
            redirect_uri: c.redirectUri,
            grant_type: "authorization_code"
          })
        });
        const token = await tokenResponse.json();
        if (!tokenResponse.ok || !token.access_token) {
          return html("Google OAuth gagal", "Google tidak berhasil menukar kode persetujuan. Periksa redirect URI dan konfigurasi OAuth.", false);
        }
        const scopes = String(token.scope || "").split(" ");
        if (!scopes.includes(YOUTUBE_UPLOAD_SCOPE) || !scopes.includes("https://www.googleapis.com/auth/youtube.readonly") || !scopes.includes(YOUTUBE_PLAYLIST_WRITE_SCOPE)) {
          return html("Izin belum lengkap", "Google belum memberikan izin upload, baca channel, dan pengelolaan playlist yang diperlukan.", false);
        }
        if (!token.refresh_token) {
          return html("Refresh token tidak tersedia", "Google tidak mengirim refresh token. Cabut akses aplikasi dari akun Google lalu mulai koneksi ulang dengan persetujuan baru.", false);
        }
        const channelResponse = await fetch("https://www.googleapis.com/youtube/v3/channels?part=id,snippet&mine=true", {
          headers: { authorization: "Bearer " + token.access_token }
        });
        const channelData = await channelResponse.json();
        if (!channelResponse.ok) return html("Gagal memeriksa channel", "Google tidak dapat memverifikasi channel YouTube pada akun ini.", false);
        const channel = (channelData.items || [])[0];
        if (!channel || channel.id !== EXPECTED_CHANNEL_ID) {
          return html("Channel tidak cocok", "Akun Google yang disetujui tidak mengarah ke channel Stillora Ambient yang dituju. Tidak ada token yang disimpan.", false);
        }
        const sealed = await encryptToken(token.refresh_token, c.encryptionKey);
        await dbUpsert(c, {
          user_id: stateData.uid,
          channel_id: channel.id,
          channel_title: channel.snippet && channel.snippet.title || "Stillora Ambient",
          encrypted_refresh_token: sealed.ciphertext,
          token_iv: sealed.iv,
          granted_scopes: scopes,
          connected_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        });
        return html("Stillora Ambient terhubung", "Channel \"" + String(channel.snippet && channel.snippet.title || "Stillora Ambient").replace(/[<>&"]/g, "") + "\": izin OAuth tersimpan dengan aman.", true);
      }

      return json({ error: "Endpoint tidak ditemukan." }, 404);
    } catch (error) {
      console.error("youtube-oauth:", error instanceof Error ? error.message : "unknown error");
      return json({ error: "Terjadi kesalahan pada layanan koneksi YouTube." }, 500);
    }
  }
});
