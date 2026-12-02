import express from "express";
import WebTorrent from "webtorrent";
import MemoryChunkStore from "memory-chunk-store";
import ffmpeg from "fluent-ffmpeg";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();

app.get("/sitemap.xml", (req, res) => {
  res.header("Content-Type", "application/xml");
  res.send(`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url>
    <loc>https://meu-stream-4k.onrender.com/</loc>
    <lastmod>2026-12-01</lastmod>
    <priority>1.0</priority>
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
  "udp://tracker.opentrackr.org:1337/announce",
  "udp://open.stealth.si:80/announce",
  "udp://tracker.torrent.eu.org:451/announce",
  "udp://tracker.bittor.pw:1337/announce",
  "udp://public.popcorn-tracker.org:6969/announce",
  "udp://tracker.dler.org:6969/announce",
  "udp://://desync.com",
  "http://opentrackr.org",
  "wss://tracker.openwebtorrent.com",
  "wss://tracker.btorrent.xyz"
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
    if (magnet && magnet.startsWith("http")) {
    try {
      const upstream = await fetch(magnet, { headers: req.headers.range ? { Range: req.headers.range } : {} });
      res.status(upstream.status);
      upstream.headers.forEach((v, k) => { if (!["content-encoding", "transfer-encoding"].includes(k)) res.setHeader(k, v); });
      const { Readable } = await import("stream");
      return Readable.fromWeb(upstream.body).pipe(res);
    } catch { return res.status(502).end(); }
  }


  try {
    const t = await getTorrent(magnet);
    if (torrents.has(magnet)) torrents.get(magnet).lastAccess = Date.now();
    const file = t.files.reduce((a, b) => (a.length > b.length ? a : b));
          if (t && file && t.pieceLength) {
      const firstPiece = Math.floor(file.offset / t.pieceLength);
      const lastPiece = Math.floor((file.offset + file.length - 1) / t.pieceLength);
      const headEnd = Math.min(lastPiece, firstPiece + Math.ceil((15 * 1024 * 1024) / t.pieceLength));
      const tailStart = Math.max(firstPiece, lastPiece - Math.ceil((5 * 1024 * 1024) / t.pieceLength));
      t.select(firstPiece, headEnd, true);
      t.select(tailStart, lastPiece, true);
    }


    res.writeHead(200, { "Content-Type": "video/mp4" });

    const isHevcOrDV = /265|hevc|dv|dolby|hdr/i.test(file.name);
    let videoOptions = [];

    if (quality === "max") {
      videoOptions = isHevcOrDV
        ? ["-c:v libx264", "-preset ultrafast", "-threads 0", "-profile:v high", "-level 4.2", "-crf 20", "-pix_fmt yuv420p"]
        : ["-c:v copy"];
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
  const t = await getTorrent(magnet);
  res.setHeader("Content-Type", "text/vtt; charset=utf-8");
  if (extIdx !== undefined) {
    const cmd = ffmpeg(t.files.at(Number(extIdx)).createReadStream());
    if (Number(start) > 0) cmd.seekInput(Number(start));
    cmd.toFormat("webvtt").pipe(res);
  } else {
    res.end();
  }
});
app.get("/search", async (req, res) => {
  const q = (req.query.q || "").trim();
  if (!q) return res.json([]);
  try {
    const base = ["https://archive.org", "/advancedsearch.php"].join("");
    const query = `title:(${q}) AND mediatype:(movies) AND format:(MPEG4)`;
    const url = `${base}?q=${encodeURIComponent(query)}&fl[]=identifier,title,item_size&sort[]=downloads+desc&rows=8&page=1&output=json`;
    const r = await fetch(url);
    const data = await r.json();
    const docs = data?.response?.docs || [];

    const results = await Promise.all(docs.map(async (doc) => {
      try {
        const mr = await fetch(["https://archive.org", "/metadata/"].join("") + encodeURIComponent(doc.identifier));
        const meta = await mr.json();
        const mp4 = (meta?.files || []).find(f => f.name && f.name.toLowerCase().endsWith(".mp4") && !f.name.includes(".ia.mp4"))
                 || (meta?.files || []).find(f => f.name && f.name.toLowerCase().endsWith(".mp4"));
        if (!mp4) return null;
        const gb = ((Number(mp4.size || doc.item_size) || 700000000) / (1024 * 1024 * 1024)).toFixed(2);
        return {
          title: Array.isArray(doc.title) ? doc.title[0] : (doc.title || doc.identifier),
          seeds: 100,
          size: gb + " GB",
          magnet: ["https://archive.org", "/download/"].join("") + `${doc.identifier}/${encodeURIComponent(mp4.name)}`
        };
      } catch { return null; }
    }));
    res.json(results.filter(Boolean));
  } catch { res.json([]); }
});


const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => console.log("Servidor Torrent Cine Stream HD rodando na porta " + PORT));
