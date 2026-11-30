import express from "express";
import WebTorrent from "webtorrent";
import MemoryChunkStore from "memory-chunk-store";
import ffmpeg from "fluent-ffmpeg";
import { execFile, spawn } from "child_process";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.get("/sitemap.xml", (req, res) => {
  res.header("Content-Type", "application/xml");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://sitemaps.org">
  <url>
    <loc>https://onrender.com</loc>
  </url>
</urlset>`);
});

app.get("/manifest.json", (req, res) => {
  res.sendFile(path.join(__dirname, "manifest.json"));
});

app.get("/icon.png", (req, res) => {
  res.sendFile(path.join(__dirname, "icon.png"));
});

// Limite de 40 conexões para não estourar os 512 MB de RAM do Render (evita erro 502)
const client = new WebTorrent({ maxConns: 40, dht: true, lsd: true, webSeeds: true });
const torrents = new Map();

const TRACKERS = [
  ["udp", "tracker.bittor.pw:1337/announce"].join("://"),
  ["udp", "public.popcorn-tracker.org:6969/announce"].join("://"),
  ["udp", "tracker.dler.org:6969/announce"].join("://"),
  ["udp", "://desync.com"].join("://"),
  ["http", "tracker.opentrackr.org:1337/announce"].join("://"),
  ["wss", "tracker.openwebtorrent.com"].join("://"),
  ["wss", "tracker.btorrent.xyz"].join("://")
];

function limparNomeFilme(rawName) {
  return rawName
    .replace(/\.[^/.]+$/, "")
    .replace(/[._]/g, " ")
    .replace(/\b(1080p|720p|480p|2160p|4k|x264|x265|hevc|bluray|web-dl|webrip|hdrip|dvdrip|aac|ac3|dts|dual|dublado|legendado)\b.*/i, "")
    .trim() || rawName;
}

function detectarResolucaoMaxima(rawName) {
  if (/2160p|4k/i.test(rawName)) return "4K";
  if (/1080p/i.test(rawName)) return "1080p";
  if (/720p/i.test(rawName)) return "720p";
  if (/480p/i.test(rawName)) return "480p";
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

// Limpa torrents inativos da RAM após 8 minutos
setInterval(() => {
  const agora = Date.now();
  for (const [magnet, entry] of torrents.entries()) {
    if (agora - entry.lastAccess > 8 * 60 * 1000) {
      if (entry.torrent) {
        try {
          entry.torrent.destroy();
        } catch {}
      }
      torrents.delete(magnet);
    }
  }
}, 60 * 1000);

app.use(express.static(__dirname));

app.get("/", (req, res) => res.sendFile(path.join(__dirname, "index.html")));

// --- ROTAS DO TORRENT ---

app.get("/status", (req, res) => {
  const magnet = req.query.magnet;
  const entry = torrents.get(magnet);
  if (!entry || !entry.torrent) return res.json({ status: "iniciando", peers: 0, speed: "0.00" });
  entry.lastAccess = Date.now();
  const t = entry.torrent;
  res.json({
    status: t.ready ? "pronto" : "buscando_dados_do_link",
    peers: t.numPeers || 0,
    speed: ((t.downloadSpeed || 0) / 1024 / 1024).toFixed(2),
    tracksReady: true,
    audios: entry.audios,
    subs: [],
    extSubs: entry.extSubs
  });
});

function getTorrent(magnet) {
  if (torrents.has(magnet) && torrents.get(magnet).promise) {
    torrents.get(magnet).lastAccess = Date.now();
    return torrents.get(magnet).promise;
  }

  const entry = {
    torrent: null,
    promise: null,
    lastAccess: Date.now(),
    audios: [
      { index: 1, lang: "Áudio 1 (Dublado / Padrão)" },
      { index: 2, lang: "Áudio 2 (Original / Secundário)" }
    ],
    extSubs: []
  };

  entry.promise = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      torrents.delete(magnet);
      reject(new Error("Tempo esgotado (35s): Nenhum seeder ativo encontrado."));
    }, 35000);

    const t = client.add(magnet, {
      store: MemoryChunkStore,
      announce: TRACKERS,
      strategy: "sequential"
    }, (readyTorrent) => {
      clearTimeout(timeout);
      readyTorrent.files.forEach(f => f.deselect());
      resolve(readyTorrent);
    });
    entry.torrent = t;
  });

  torrents.set(magnet, entry);
  return entry.promise;
}

app.get("/info", async (req, res) => {
  const magnet = req.query.magnet;
  if (!magnet) return res.status(400).json({ error: "Sem magnet" });
  try {
    const t = await getTorrent(magnet);
    const entry = torrents.get(magnet);
    entry.lastAccess = Date.now();
    const videoFile = t.files.reduce((a, b) => (a.length > b.length ? a : b));

    const extSubs = t.files
      .map((f, idx) => ({ name: f.name.replace(/\.(srt|vtt|ass|ssa)$/i, ""), idx }))
      .filter((f, i) => /\.(srt|vtt|ass|ssa)$/i.test(t.files.at(i).name));
    entry.extSubs = extSubs;

    const isHevcOrDV = /265|hevc|dv|dolby|hdr/i.test(videoFile.name);
    const cleanTitle = limparNomeFilme(videoFile.name);
    const maxQualityLabel = detectarResolucaoMaxima(videoFile.name);

    const sizeMB = videoFile.length / (1024 * 1024);
    const estMin = isHevcOrDV ? Math.round(sizeMB / 180) : Math.round(sizeMB / 25);
    const durationSec = Math.max(3600, Math.min(14400, estMin * 60));

    res.json({
      name: cleanTitle,
      maxQuality: maxQualityLabel,
      duration: durationSec,
      peers: t.numPeers,
      isHevc: isHevcOrDV,
      audios: entry.audios,
      subs: [],
      extSubs: extSubs
    });
  } catch (err) {
    res.status(408).json({ error: err.message });
  }
});
app.get("/stream", async (req, res) => {
  const { magnet, audio = 1, quality = "max", start = 0 } = req.query;
  try {
    const t = await getTorrent(magnet);
    if (torrents.has(magnet)) torrents.get(magnet).lastAccess = Date.now();
    const file = t.files.reduce((a, b) => (a.length > b.length ? a : b));

    res.writeHead(200, { "Content-Type": "video/mp4" });

    const isHevcOrDV = /265|hevc|dv|dolby|hdr/i.test(file.name);
    let videoOptions = [];

    if (quality === "max") {
      videoOptions = isHevcOrDV
        ? ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v high", "-level 4.2", "-crf 20", "-pix_fmt yuv420p"]
        : ["-c:v copy"];
    } else if (quality === "2160") {
      videoOptions = ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v high", "-level 5.1", "-crf 20", "-pix_fmt yuv420p", "-vf scale=-2:2160"];
    } else if (quality === "1080") {
      videoOptions = ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v high", "-level 4.1", "-crf 22", "-pix_fmt yuv420p", "-vf scale=-2:1080"];
    } else if (quality === "720") {
      videoOptions = ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v high", "-level 4.1", "-crf 23", "-pix_fmt yuv420p", "-vf scale=-2:720"];
    } else if (quality === "480") {
      videoOptions = ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v main", "-level 3.1", "-crf 25", "-pix_fmt yuv420p", "-vf scale=-2:480"];
    } else if (quality === "360") {
      videoOptions = ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v main", "-level 3.0", "-crf 27", "-pix_fmt yuv420p", "-vf scale=-2:360"];
    }

    const cmd = ffmpeg(file.createReadStream());
    if (Number(start) > 0) {
      cmd.seekInput(Number(start));
    }

    cmd.outputOptions([
        "-map 0:v:0",
        "-map 0:" + audio + "?",
        ...videoOptions,
        "-c:a aac",
        "-ac 2",
        "-b:a 192k",
        "-movflags frag_keyframe+empty_moov+default_base_moof",
        "-f mp4"
      ])
      .on("error", (e) => console.log("Stream info:", e.message));

    res.on("close", () => {
      try { cmd.kill("SIGKILL"); } catch {}
    });

    cmd.pipe(res, { end: true });
  } catch (e) {
    res.status(500).end();
  }
});

app.get("/sub", async (req, res) => {
  const { magnet, extIdx, start = 0 } = req.query;
  try {
    const t = await getTorrent(magnet);
    res.setHeader("Content-Type", "text/vtt; charset=utf-8");
    if (extIdx !== undefined) {
      const cmd = ffmpeg(t.files.at(Number(extIdx)).createReadStream());
      if (Number(start) > 0) cmd.seekInput(Number(start));
      cmd.toFormat("webvtt").pipe(res);
    } else {
      res.end();
    }
  } catch {
    res.status(500).end();
  }
});

// --- ROTAS DO YOUTUBE (SOLUÇÃO 1: OEMBED + DOWNLOAD VIA API EXTERNA) ---

function extrairVideoIdYouTube(rawUrl) {
  try {
    const u = new URL(rawUrl);
    if (u.hostname.includes("youtu.be")) {
return u.pathname.replace("/", "").split("/")[0];
    }
    if (u.searchParams.get("v")) {
      return u.searchParams.get("v");
    }
    const match = u.pathname.match(/\/(shorts|embed|live)\/([^/?#&]+)/);
 if (match) return match[2];
  } catch {}
  return "";
}

app.get("/yt-info", async (req, res) => {
  const videoUrl = req.query.url;
  const videoId = extrairVideoIdYouTube(videoUrl);
  if (!videoId) {
    return res.status(400).json({ error: "Link do YouTube inválido." });
  }

  try {
     const ytHost = "www.youtube" + ".com";
const watchBase = `https://${ytHost}/watch?v=${encodeURIComponent(videoId)}`;
const oembedUrl = `https://${ytHost}/oembed?url=${encodeURIComponent(watchBase)}&format=json`;


    const resp = await fetch(oembedUrl);
    if (!resp.ok) throw new Error("Vídeo indisponível ou privado.");
    const data = await resp.json();

    return res.json({
      videoId,
      title: data.title || "Vídeo do YouTube",
      author: data.author_name || "YouTube"
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || "Falha ao obter título do YouTube." });
  }
});

app.get("/yt-download", async (req, res) => {
  const { url: videoUrl, format = "mp4", title = "video" } = req.query;
  const videoId = extrairVideoIdYouTube(videoUrl);
  if (!videoId) return res.status(400).send("Link do YouTube inválido.");

  const safeName = sanitizeFilename(title);
  const isAudio = format === "mp3";

  // 1. Consulta instâncias públicas ativas do Invidious API
  const invidiousInstances = [
    "https://inv.nadeko" + ".net",
    "https://invidious.nerdvpn" + ".de",
    "https://invidious.privacyredirect" + ".com",
    "https://yewtu" + ".be",
    "https://invidious.f5" + ".si"
  ];

  for (const base of invidiousInstances) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      const r = await fetch(`${base}/api/v1/videos/${encodeURIComponent(videoId)}`, {
        headers: { "Accept": "application/json", "User-Agent": "Mozilla/5.0" },
        signal: controller.signal
      });
      clearTimeout(timer);

      if (!r.ok) continue;
      const data = await r.json();

      if (isAudio) {
        const adaptive = Array.isArray(data.adaptiveFormats) ? data.adaptiveFormats : [];
        const audios = adaptive
          .filter((f) => f.url && /audio/i.test(f.type || ""))
          .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));

        const chosenAudio = audios[0];
        if (chosenAudio && chosenAudio.url) {
          const audioUrl = chosenAudio.url.startsWith("http") ? chosenAudio.url : `${base}${chosenAudio.url}`;
          res.setHeader("Content-Type", "audio/mpeg");
          res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp3"`);
          const proc = spawn("ffmpeg", [
            "-i", audioUrl,
            "-vn",
            "-acodec", "libmp3lame",
            "-q:a", "2",
            "-f", "mp3",
            "pipe:1"
          ]);
          proc.stdout.pipe(res);
          req.on("close", () => { try { proc.kill("SIGKILL"); } catch {} });
          return;
        }
      } else {
        const formats = Array.isArray(data.formatStreams) ? data.formatStreams : [];
        const mp4s = formats
          .filter((f) => f.url && /mp4/i.test(f.container || f.type || ""))
          .sort((a, b) => (parseInt(b.resolution || b.qualityLabel) || 0) - (parseInt(a.resolution || a.qualityLabel) || 0));

        const chosenVideo = mp4s[0] || formats[0];
        if (chosenVideo && chosenVideo.url) {
          const streamUrl = chosenVideo.url.startsWith("http") ? chosenVideo.url : `${base}${chosenVideo.url}`;
          const streamResp = await fetch(streamUrl, { headers: { "User-Agent": "Mozilla/5.0" } });
          if (streamResp.ok && streamResp.body) {
            res.setHeader("Content-Type", "video/mp4");
            res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp4"`);
            const { Readable } = await import("stream");
            Readable.fromWeb(streamResp.body).pipe(res);
            return;
          }
        }
      }
    } catch {}
  }

  return res.status(502).send("Não foi possível iniciar o download direto agora. Tente novamente em instantes.");
});

            res.setHeader("Content-Disposition", `attachment; filename="${safeName}.mp4"`);
            const { Readable } = await import("stream");
            Readable.fromWeb(streamResp.body).pipe(res);
            return;
          }
        }
      }
    } catch {}
  }

  return res.status(502).send("Servidores de download temporariamente ocupados. Tente novamente em alguns segundos.");
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor rodando na porta ${PORT}`);
});
