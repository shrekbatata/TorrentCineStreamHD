import express from "express";
import WebTorrent from "webtorrent";
import MemoryChunkStore from "memory-chunk-store";
import ffmpeg from "fluent-ffmpeg";
import { execFile } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.get("/sitemap.xml", (req, res) => {
  res.header("Content-Type", "application/xml");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://torrentcinestreamhd.onrender.com</loc>
  </url>
</urlset>`);
});

app.get("/manifest.json", (req, res) => {
  res.sendFile(path.join(__dirname, "manifest.json"));
});

app.get("/icon.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon.png"));
});

const client = new WebTorrent({ maxConns: 150, dht: true, lsd: true, webSeeds: true });
const torrents = new Map();

const TRACKERS = [
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://tracker.bittor.pw:1337/announce",
  "udp://public.popcorn-tracker.org:6969/announce",
  "udp://tracker.dler.org:6969/announce",
  "udp://tracker.desync.com:6969/announce",
  "http://tracker.opentrackr.org:1337/announce",
  "wss://tracker.openwebtorrent.com",
  "wss://tracker.btorrent.xyz"
];

function limparNomeFilme(rawName) {
  let titulo = String(rawName || "");
  titulo = titulo.replace(/\.(mkv|mp4|avi|mov|wmv)$/i, "");
  titulo = titulo.replace(/[._]/g, " ");
  titulo = titulo.replace(/\b(2160p|1080p|720p|480p|4k|web-?dl|webrip|bluray|bdrip|brrip|hdrip|x264|x265|hevc|h264|h265|dv|dolby|hdr|hdr10\+?|dual|dublado|legendado|5\.1|2\.0|aac|ac3|dts|remux).*$/i, "");
  titulo = titulo.replace(/[\[\(\-\s]+$/, "").trim();
  return titulo || String(rawName);
}

function detectarResolucaoMaxima(rawName) {
  if (/2160p|4k/i.test(rawName)) return "4K (2160p)";
  if (/1080p/i.test(rawName)) return "Full HD (1080p)";
  if (/720p/i.test(rawName)) return "HD (720p)";
  if (/480p/i.test(rawName)) return "SD (480p)";
  return "Original";
}

function isValidYouTubeUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!["http:", "https:"].includes(parsed.protocol)) return false;
    const host = parsed.hostname.replace(/^www\./, "").toLowerCase();
    return (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtu.be"
    );
  } catch {
    return false;
  }
}

function sanitizeFilename(title = "video") {
  return (
    String(title)
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "_")
      .slice(0, 80) || "video"
  );
}

// Limpa torrents inativos da memória RAM após 10 minutos para economizar RAM no plano gratuito
setInterval(() => {
  const agora = Date.now();
  for (const [magnet, entry] of torrents.entries()) {
    if (agora - entry.lastAccess > 10 * 60 * 1000) {
      if (entry.torrent) entry.torrent.destroy();
      torrents.delete(magnet);
    }
  }
}, 3 * 60 * 1000);

app.use(express.static(__dirname));

app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

// --- ROTAS DO YOUTUBE ---

app.get("/yt/qualities", (req, res) => {
  const videoUrl = String(req.query.url || "").trim();
  if (!isValidYouTubeUrl(videoUrl)) {
    return res.status(400).json({ error: "URL do YouTube inválida." });
  }

  execFile(
    "yt-dlp",
    ["-J", "--no-playlist", "--no-warnings", videoUrl],
    { maxBuffer: 1024 * 1024 * 25 },
    (err, stdout, stderr) => {
      if (err) {
        console.error("Erro yt-dlp:", stderr || err.message);
        return res.status(500).json({ error: "Não foi possível obter as qualidades do vídeo." });
      }

      try {
        const info = JSON.parse(stdout);
        const formats = Array.isArray(info.formats) ? info.formats : [];

        const candidates = formats
          .filter((f) => f.vcodec && f.vcodec !== "none" && Number(f.height) > 0)
          .map((f) => {
            const height = Number(f.height);
            const fps = Number(f.fps) || 30;
            const hasAudio = Boolean(f.acodec && f.acodec !== "none");
            const label = `${height}p${fps > 30 ? fps : ""}`;

            return {
              formatId: String(f.format_id),
              label,
              height,
              fps,
              ext: f.ext || "mp4",
              hasAudio,
              filesize: f.filesize || f.filesize_approx || null
            };
          });

        const byLabel = new Map();
        for (const fmt of candidates) {
          const current = byLabel.get(fmt.label);
          const score = (item) => (item.hasAudio ? 1000 : 0) + item.fps;
          if (!current || score(fmt) > score(current)) {
            byLabel.set(fmt.label, fmt);
          }
        }

        const qualities = Array.from(byLabel.values()).sort((a, b) => {
          if (b.height !== a.height) return b.height - a.height;
          return b.fps - a.fps;
        });

        return res.json({
          title: info.title || "Vídeo do You
