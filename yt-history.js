const HISTORY_STORAGE_KEY = "tcshd_watch_history_v1";
let modoYouTube = false;
let ytUrlAtual = "";
let ytTituloAtual = "video";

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
  const dlBtn = document.getElementById("ytDownloadBtn");
  const mp3Btn = document.getElementById("ytMp3Btn");

  if (ehLinkYouTube(link)) {
    modoYouTube = true;
    ytUrlAtual = link;
    if (dlBtn) dlBtn.style.display = "none";
    if (mp3Btn) mp3Btn.style.display = "none";
    document.getElementById("movieTitle").textContent = "Carregando vídeo do YouTube...";
    document.getElementById("movieStats").textContent = "Obtendo qualidades disponíveis...";

    try {
      const resp = await fetch(`/yt-info?url=${encodeURIComponent(link)}`);
      const data = await resp.json();
      if (!resp.ok || data.error) {
        document.getElementById("movieTitle").textContent = "Erro no YouTube";
        document.getElementById("movieStats").textContent = data.error || "Falha ao carregar vídeo.";
        return;
      }

      ytTituloAtual = data.title || "video";
      document.getElementById("movieTitle").textContent = ytTituloAtual;
      document.getElementById("movieStats").textContent = "YouTube HD • Pronto para assistir";
      salvarNoHistorico(ytTituloAtual, link);

      const qualitySel = document.getElementById("qualitySel");
      qualitySel.innerHTML = `<option value="best">Qualidade Máxima (YouTube)</option>`;
      if (Array.isArray(data.qualities)) {
        data.qualities.forEach(q => {
          const opt = document.createElement("option");
          opt.value = String(q.height);
          opt.textContent = q.label;
          qualitySel.appendChild(opt);
        });
      }

      document.getElementById("audioSel").style.display = "none";
      document.getElementById("subSel").style.display = "none";
      document.getElementById("controles").style.display = "flex";
      document.getElementById("seekBox").style.display = "flex";

      reproduzirYouTube("best");
    } catch (e) {
      document.getElementById("movieTitle").textContent = "Erro de conexão";
      document.getElementById("movieStats").textContent = e.message;
    }
  } else {
    modoYouTube = false;
    if (dlBtn) dlBtn.style.display = "none";
    if (mp3Btn) mp3Btn.style.display = "none";
    document.getElementById("audioSel").style.display = "";
    document.getElementById("subSel").style.display = "";

    const nomeMagnet = extrairNomeDoMagnet(link);
    if (nomeMagnet) salvarNoHistorico(nomeMagnet, link);

    if (typeof iniciarFilme === "function") iniciarFilme();
  }
}

function reproduzirYouTube(height) {
  const video = document.getElementById("player");
  const streamUrl = `/yt-stream?url=${encodeURIComponent(ytUrlAtual)}&height=${encodeURIComponent(height)}`;
  const downloadUrl = `/yt-stream?url=${encodeURIComponent(ytUrlAtual)}&height=${encodeURIComponent(height)}&download=1&title=${encodeURIComponent(ytTituloAtual)}`;
  const mp3Url = `/yt-stream?url=${encodeURIComponent(ytUrlAtual)}&format=mp3&download=1&title=${encodeURIComponent(ytTituloAtual)}`;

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
}

function trocarQualidadeMidia() {
  if (modoYouTube) {
    const q = document.getElementById("qualitySel").value;
    reproduzirYouTube(q);
  } else if (typeof tocar === "function") {
    tocar(typeof currentOffset !== "undefined" ? currentOffset : 0);
  }
}

document.addEventListener("DOMContentLoaded", () => {
  renderizarHistorico();
  const movieTitleEl = document.getElementById("movieTitle");
  if (movieTitleEl) {
    const titleObserver = new MutationObserver(() => {
      const texto = movieTitleEl.textContent.trim();
      const linkAtual = document.getElementById("magnet").value.trim();
      const ignorar = [
        "Nenhum vídeo carregado", "Nenhum filme carregado",
        "Conectando aos peers...", "Carregando vídeo do YouTube...",
        "Erro no YouTube", "Erro de conexão", "Falha ao carregar torrent"
      ];
      if (texto && linkAtual && !ignorar.includes(texto) && !texto.startsWith("Buscando")) {
        salvarNoHistorico(texto, linkAtual);
      }
    });
    titleObserver.observe(movieTitleEl, { childList: true, characterData: true, subtree: true });
  }
});
