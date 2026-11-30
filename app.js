const HISTORY_STORAGE_KEY = "tcshd_watch_history_v1";
let currentMode = "torrent";
let currentLink = "";
let currentOffset = 0;
let totalDuration = 7200;
let ytTituloAtual = "video";
let statusTimer = null;
let hudTimer = null;
let isDraggingSlider = false;

const video = document.getElementById("player");
const seekSlider = document.getElementById("seekSlider");
const playBtn = document.getElementById("playBtn");

function formatarTempo(seg) {
  seg = Math.max(0, Math.floor(seg || 0));
  const h = String(Math.floor(seg / 3600)).padStart(2, "0");
  const m = String(Math.floor((seg % 3600) / 60)).padStart(2, "0");
  const s = String(seg % 60).padStart(2, "0");
  return `${h}:${m}:${s} (${Math.floor(seg / 60)} min)`;
}

function toggleHistorySidebar(forceState) {
  const sidebar = document.getElementById("historySidebar");
  const backdrop = document.getElementById("historyBackdrop");
  if (!sidebar || !backdrop) return;
  const shouldOpen = typeof forceState === "boolean"
    ? forceState
    : !sidebar.classList.contains("open");
  sidebar.classList.toggle("open", shouldOpen);
  backdrop.classList.toggle("open", shouldOpen);
}

function limparTituloParaHistorico(rawName) {
  if (!rawName) return "";
  let nome = String(rawName).trim();
  nome = nome.replace(/\.(mp4|mkv|avi|mov|wmv|flv|webm|m4v|ts|mpeg|mpg)$/i, "");
  nome = nome.replace(/[._]+/g, " ");
  nome = nome.replace(/\b(2160p|1080p|720p|480p|360p|4k|8k|hd|fullhd|uhd|web-dl|webdl|webrip|web|bluray|blu-ray|bdrip|brrip|hdrip|dvdrip|hdtv|cam|ts|tc|x264|x265|h264|h265|hevc|avc|10bit|8bit|hdr|hdr10|dv|dolby|vision|atmos|aac|ac3|eac3|ddp5\.1|dd5\.1|dts|truehd|mp3|flac|5\.1|7\.1|2\.0|dual|dublado|legendado|nacional|pt-br|ptbr|eng|subbed|remux|repack|proper|extended|unrated|directors cut)\b.*/i, "");
  nome = nome.replace(/\[[^\]]*\]/g, "").replace(/\(\s*\)/g, "").trim();
  return nome || rawName.replace(/\.[^/.]+$/, "").trim();
}

function extrairNomeDoMagnet(magnetLink) {
  try {
    const match = magnetLink.match(/[?&]dn=([^&]+)/i);
    if (match && match[1]) {
      return limparTituloParaHistorico(decodeURIComponent(match[1].replace(/\+/g, " ")));
    }
  } catch {}
  return "";
}

function obterHistorico() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    const lista = JSON.parse(raw || "[]");
    return Array.isArray(lista) ? lista : [];
  } catch {
    return [];
  }
}

function salvarNoHistorico(nomeBruto, linkOriginal) {
  const nomeLimpo = limparTituloParaHistorico(nomeBruto);
  if (!nomeLimpo || !linkOriginal) return;
  const lista = obterHistorico().filter(item => item.link !== linkOriginal);
  lista.unshift({ name: nomeLimpo, link: linkOriginal, updatedAt: Date.now() });
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(lista.slice(0, 30)));
  renderizarHistorico();
}

function removerItemHistorico(index, event) {
  event.stopPropagation();
  const lista = obterHistorico();
  lista.splice(index, 1);
  localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(lista));
  renderizarHistorico();
}

function limparTodoHistorico() {
  localStorage.removeItem(HISTORY_STORAGE_KEY);
  renderizarHistorico();
}

function renderizarHistorico() {
  const container = document.getElementById("historyList");
  if (!container) return;
  const lista = obterHistorico();
  if (!lista.length) {
    container.innerHTML = `<div class="history-empty">Nenhum vídeo assistido ainda.</div>`;
    return;
  }
  container.innerHTML = "";
  lista.forEach((item, idx) => {
    const row = document.createElement("div");
    row.className = "history-item";
    row.title = item.name;
    row.onclick = () => {
      document.getElementById("magnet").value = item.link;
      toggleHistorySidebar(false);
      carregarMidia();
    };

    const titleSpan = document.createElement("span");
    titleSpan.className = "history-item-name";
    titleSpan.textContent = item.name;

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "history-del-btn";
    delBtn.textContent = "✕";
    delBtn.title = "Remover do histórico";
    delBtn.onclick = (e) => removerItemHistorico(idx, e);

    row.appendChild(titleSpan);
    row.appendChild(delBtn);
    container.appendChild(row);
  });
}

function ehLinkYouTube(texto) {
  return /^(https?:\/\/)?(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\/.+/i.test(texto.trim());
}
async function carregarMidia() {
  const link = document.getElementById("magnet").value.trim();
  if (!link) return;

  if (statusTimer) clearInterval(statusTimer);
  currentLink = link;
  currentOffset = 0;

  const titleEl = document.getElementById("movieTitle");
  const statsEl = document.getElementById("movieStats");
  const controlesEl = document.getElementById("controles");
  const seekBoxEl = document.getElementById("seekBox");
  const dlBtn = document.getElementById("ytDownloadBtn");
  const mp3Btn = document.getElementById("ytMp3Btn");

    const ytIframe = document.getElementById("ytIframe");

  if (ehLinkYouTube(link)) {
    currentMode = "youtube";
    if (dlBtn) dlBtn.style.display = "none";
    if (mp3Btn) mp3Btn.style.display = "none";
    titleEl.textContent = "Carregando vídeo do YouTube...";
    statsEl.textContent = "Conectando ao player oficial...";
    controlesEl.style.display = "none";
    seekBoxEl.style.display = "none";

    video.pause();
    video.removeAttribute("src");
    video.style.display = "none";
    try {
      const resp = await fetch(`/yt-info?url=${encodeURIComponent(link)}`);
      const data = await resp.json();
      if (!resp.ok || data.error || !data.videoId) {
        titleEl.textContent = "Erro no YouTube";
        statsEl.textContent = data.error || "Link do YouTube inválido.";
        return;
      }

      ytTituloAtual = data.title || "video";
      titleEl.textContent = ytTituloAtual;
      statsEl.textContent = `YouTube HD (${data.author || "Oficial"}) • Pronto`;
      salvarNoHistorico(ytTituloAtual, link);

      if (ytIframe) {
        const embedHost = "www.youtube-nocookie" + ".com";
        ytIframe.src = `https://${embedHost}/embed/${encodeURIComponent(data.videoId)}?autoplay=1&rel=0`;
        ytIframe.style.display = "block";
      }

      if (dlBtn) {
        dlBtn.href = `/yt-download?url=${encodeURIComponent(link)}&format=mp4&quality=720&title=${encodeURIComponent(ytTituloAtual)}`;
        dlBtn.target = "_blank";
        dlBtn.rel = "noopener noreferrer";
        dlBtn.style.display = "inline-block";
      }
      if (mp3Btn) {
        mp3Btn.href = `/yt-download?url=${encodeURIComponent(link)}&format=mp3&title=${encodeURIComponent(ytTituloAtual)}`;
        mp3Btn.target = "_blank";
        mp3Btn.rel = "noopener noreferrer";
        mp3Btn.style.display = "inline-block";
      }
    } catch (e) {
      titleEl.textContent = "Erro de conexão";
      statsEl.textContent = e.message;
    }
    return;

    } catch (e) {
      titleEl.textContent = "Erro de conexão";
      statsEl.textContent = e.message;
    }
    return;
  }

  // MODO TORRENT
  if (ytIframe) {
    ytIframe.src = "";
    ytIframe.style.display = "none";
  }
  video.style.display = "block";

  titleEl.textContent = "Conectando aos peers...";
  statsEl.textContent = "Buscando metadados do torrent...";
  controlesEl.style.display = "none";

  const nomeMagnet = extrairNomeDoMagnet(link);
  if (nomeMagnet) salvarNoHistorico(nomeMagnet, link);

  statusTimer = setInterval(async () => {
    try {
      const r = await fetch(`/status?magnet=${encodeURIComponent(currentLink)}`);
      const st = await r.json();
      statsEl.textContent = st.status !== "pronto"
        ? `Conectando... Peers: ${st.peers} | Velocidade: ${st.speed} MB/s`
        : `Status: pronto | Peers conectados: ${st.peers} | Velocidade: ${st.speed} MB/s`;
    } catch {}
  }, 3000);

  try {
    const res = await fetch(`/info?magnet=${encodeURIComponent(link)}`);
    const info = await res.json();
    if (!res.ok) throw new Error(info.error || "Erro ao carregar torrent.");

    titleEl.textContent = info.name;
    salvarNoHistorico(info.name, link);
    totalDuration = info.duration || 7200;
    seekSlider.max = totalDuration;
    document.getElementById("duracaoTotalLabel").textContent = `Duração Total: ${formatarTempo(totalDuration)}`;

    const audioSel = document.getElementById("audioSel");
    const subSel = document.getElementById("subSel");
    const qualitySel = document.getElementById("qualitySel");

    audioSel.style.display = "";
    subSel.style.display = "";

    audioSel.innerHTML = "";
    (info.audios || []).forEach((a) => {
      const opt = document.createElement("option");
      opt.value = a.index;
      opt.textContent = a.lang;
      audioSel.appendChild(opt);
    });

    subSel.innerHTML = `<option value="">Sem Legenda</option>`;
    (info.extSubs || []).forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.idx;
      opt.textContent = s.name;
      subSel.appendChild(opt);
    });

    qualitySel.innerHTML = `
      <option value="max" id="optMaxQuality">Qualidade Máxima (${info.maxQuality || "Original"})</option>
      <option value="auto" id="optAutoQuality">Automático (Ajusta pela Internet)</option>
      <optgroup label="Escolher Resolução Manual">
        <option value="1080">Full HD (1080p)</option>
        <option value="720">HD (720p)</option>
        <option value="480">SD (480p)</option>
        <option value="360">Economia de Dados (360p)</option>
      </optgroup>
    `;

    controlesEl.style.display = "flex";
    seekBoxEl.style.display = "flex";

    tocar(0);
  } catch (err) {
    clearInterval(statusTimer);
    titleEl.textContent = "Falha ao carregar torrent";
    statsEl.textContent = err.message;
  }
}

function iniciarFilme() {
  carregarMidia();
}

function tocar(offset = 0) {
  currentOffset = Number(offset) || 0;
  const quality = document.getElementById("qualitySel").value;

  if (currentMode === "youtube") {
    const streamUrl = `/yt-stream?url=${encodeURIComponent(currentLink)}&height=${encodeURIComponent(quality)}`;
    const downloadUrl = `/yt-stream?url=${encodeURIComponent(currentLink)}&height=${encodeURIComponent(quality)}&download=1&title=${encodeURIComponent(ytTituloAtual)}`;
    const mp3Url = `/yt-stream?url=${encodeURIComponent(currentLink)}&format=mp3&download=1&title=${encodeURIComponent(ytTituloAtual)}`;

    const dlBtn = document.getElementById("ytDownloadBtn");
    if (dlBtn) {
      dlBtn.href = downloadUrl;
      dlBtn.style.display = "inline-block";
    }
    const mp3Btn = document.getElementById("ytMp3Btn");
    if (mp3Btn) {
      mp3Btn.href = mp3Url;
      mp3Btn.style.display = "inline-block";
    }

    video.src = streamUrl;
    video.load();
    video.play().catch(() => {});
  } else {
    const audio = document.getElementById("audioSel").value || 1;
    const q = quality === "auto" ? "720" : quality;
    video.src = `/stream?magnet=${encodeURIComponent(currentLink)}&audio=${audio}&quality=${q}&start=${currentOffset}`;
    mudarLegenda();
    video.play().catch(() => {});
  }
  playBtn.textContent = "⏸ Pausar";
}

function trocarQualidadeMidia() {
  tocar(currentMode === "youtube" ? 0 : currentOffset);
}

function mudarLegenda() {
  if (currentMode !== "torrent") return;
  Array.from(video.querySelectorAll("track")).forEach((t) => t.remove());
  const extIdx = document.getElementById("subSel").value;
  if (extIdx !== "") {
    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = "Legenda";
    track.srclang = "pt";
    track.default = true;
    track.src = `/sub?magnet=${encodeURIComponent(currentLink)}&extIdx=${extIdx}&start=${currentOffset}`;
    video.appendChild(track);
  }
}

function togglePlay() {
  if (!video.src) return;
  if (video.paused) {
    video.play();
    playBtn.textContent = "⏸ Pausar";
  } else {
    video.pause();
    playBtn.textContent = "▶ Tocar";
  }
}

function pularSlider(val) {
  isDraggingSlider = false;
  tocar(Number(val));
}

function atualizarPreviewTempo(val) {
  isDraggingSlider = true;
  document.getElementById("tempoAtualLabel").textContent = `Assistindo: ${formatarTempo(val)}`;
}

video.addEventListener("timeupdate", () => {
  if (isDraggingSlider) return;
  const atual = currentOffset + video.currentTime;
  seekSlider.value = Math.min(totalDuration, atual);
  document.getElementById("tempoAtualLabel").textContent = `Assistindo: ${formatarTempo(atual)}`;
});

video.addEventListener("play", () => { playBtn.textContent = "⏸ Pausar"; });
video.addEventListener("pause", () => { playBtn.textContent = "▶ Tocar"; });

function toggleMute() {
  video.muted = !video.muted;
  document.getElementById("volIcon").textContent = video.muted || video.volume === 0 ? "🔇" : "🔊";
}

function mudarVolume(val) {
  video.volume = Number(val);
  video.muted = video.volume === 0;
  document.getElementById("volIcon").textContent = video.muted ? "🔇" : "🔊";
}

function toggleFullscreen() {
  const box = document.getElementById("playerBox");
  if (!document.fullscreenElement) {
    box.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
}

function mostrarHud() {
  const box = document.getElementById("playerBox");
  box.classList.remove("hide-hud");
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    if (document.fullscreenElement && !video.paused) {
      box.classList.add("hide-hud");
    }
  }, 3000);
}

renderizarHistorico();
