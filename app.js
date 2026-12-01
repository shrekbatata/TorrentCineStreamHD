var currentMagnet = "";
var statusTimer = null;
var totalDurationSec = 7200;
var currentOffset = 0;
var jaIniciou = false;
var hudTimer = null;
var lastVolume = 1;
var autoQualityAtual = "1080";
var baixaVelocidadeCont = 0;
var HISTORY_KEY = "cine_stream_magnet_history";

// --- GERENCIAMENTO DO HISTÓRICO LATERAL (APENAS MAGNET LINKS) ---
function obterHistorico() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY)) || [];
  } catch (e) {
    return [];
  }
}

function salvarNoHistorico(nome, magnet) {
  if (!magnet || !magnet.startsWith("magnet:?")) return;
  var lista = obterHistorico().filter(function (item) {
    return item.magnet !== magnet;
  });
  lista.unshift({
    name: nome || "Filme Torrent",
    magnet: magnet,
    date: Date.now()
  });
  if (lista.length > 25) lista = lista.slice(0, 25);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(lista));
  } catch (e) {}
  renderizarHistorico();
}

function removerDoHistorico(index, event) {
  if (event) event.stopPropagation();
  var lista = obterHistorico();
  lista.splice(index, 1);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(lista));
  } catch (e) {}
  renderizarHistorico();
}

function limparTodoHistorico() {
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch (e) {}
  renderizarHistorico();
}

function carregarDoHistorico(magnet) {
  document.getElementById("magnet").value = magnet;
  toggleHistorySidebar(false);
  iniciarFilme();
}

function renderizarHistorico() {
  var container = document.getElementById("historyList");
  if (!container) return;
  var lista = obterHistorico();
  if (lista.length === 0) {
    container.innerHTML = '<div class="history-empty">Nenhum filme assistido ainda.</div>';
    return;
  }
  container.innerHTML = "";
  lista.forEach(function (item, idx) {
    var div = document.createElement("div");
    div.className = "history-item";
    div.onclick = function () {
      carregarDoHistorico(item.magnet);
    };

    var span = document.createElement("span");
    span.className = "history-item-name";
    span.innerText = "🎬 " + item.name;

    var delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "history-del-btn";
    delBtn.title = "Remover";
    delBtn.innerText = "✕";
    delBtn.onclick = function (e) {
      removerDoHistorico(idx, e);
    };

    div.appendChild(span);
    div.appendChild(delBtn);
    container.appendChild(div);
  });
}

function toggleHistorySidebar(forceState) {
  var sidebar = document.getElementById("historySidebar");
  var backdrop = document.getElementById("historyBackdrop");
  if (!sidebar || !backdrop) return;
  var abrir = typeof forceState === "boolean" ? forceState : !sidebar.classList.contains("open");
  if (abrir) {
    renderizarHistorico();
    sidebar.classList.add("open");
    backdrop.classList.add("open");
  } else {
    sidebar.classList.remove("open");
    backdrop.classList.remove("open");
  }
}

// --- CONTROLES DO PLAYER ---
function formatarTempo(s) {
  s = Math.floor(s || 0);
  var h = Math.floor(s / 3600);
  var m = Math.floor((s % 3600) / 60);
  var g = s % 60;
  return String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0") + ":" + String(g).padStart(2, "0");
}

function togglePlay() {
  var v = document.getElementById("player");
  var b = document.getElementById("playBtn");
  if (v.paused) {
    v.play();
    b.innerText = "⏸ Pausar";
  } else {
    v.pause();
    b.innerText = "▶ Tocar";
  }
}

function atualizarIconeVolume(vol) {
  var icon = document.getElementById("volIcon");
  if (!icon) return;
  if (vol === 0) icon.innerText = "🔇";
  else if (vol < 0.5) icon.innerText = "🔉";
  else icon.innerText = "🔊";
}

function mudarVolume(val) {
  var num = Number(val);
  var v = document.getElementById("player");
  v.volume = num;
  v.muted = (num === 0);
  if (num > 0) lastVolume = num;
  atualizarIconeVolume(num);
}

function toggleMute() {
  var v = document.getElementById("player");
  var slider = document.getElementById("volSlider");
  if (v.muted || v.volume === 0) {
    v.muted = false;
    v.volume = lastVolume || 1;
    slider.value = v.volume;
    atualizarIconeVolume(v.volume);
  } else {
    lastVolume = v.volume || 1;
    v.muted = true;
    v.volume = 0;
    slider.value = 0;
    atualizarIconeVolume(0);
  }
}

function mostrarHud() {
  var box = document.getElementById("playerBox");
  box.classList.remove("hide-hud");
  clearTimeout(hudTimer);
  if (document.fullscreenElement) {
    hudTimer = setTimeout(function () {
      box.classList.add("hide-hud");
    }, 3000);
  }
}

document.addEventListener("fullscreenchange", function () {
  mostrarHud();
});

function toggleFullscreen() {
  var box = document.getElementById("playerBox");
  if (!document.fullscreenElement) box.requestFullscreen();
  else document.exitFullscreen();
}

var playerEl = document.getElementById("player");
playerEl.addEventListener("timeupdate", function () {
  var r = currentOffset + playerEl.currentTime;
  document.getElementById("tempoAtualLabel").innerText = "Assistindo: " + formatarTempo(r) + " (" + Math.floor(r / 60) + " min)";
  if (totalDurationSec > 0) document.getElementById("seekSlider").value = Math.min(totalDurationSec, Math.floor(r));
});

function atualizarPreviewTempo(val) {
  document.getElementById("tempoAtualLabel").innerText = "Pular para: " + formatarTempo(val) + " (" + Math.floor(val / 60) + " min)";
}

function pularSlider(val) {
  tocar(Number(val));
}

function preencherSeletoresReais(audios, subs, extSubs) {
  var aSel = document.getElementById("audioSel");
  var audioAtual = aSel.value;
  if (audios && audios.length > 0) {
    aSel.innerHTML = "";
    audios.forEach(function (a) {
      var o = document.createElement("option");
      o.value = a.index;
      o.text = a.lang;
      aSel.appendChild(o);
    });
    if (audioAtual) aSel.value = audioAtual;
  }

  var sSel = document.getElementById("subSel");
  var totalLegendas = (subs ? subs.length : 0) + (extSubs ? extSubs.length : 0);

  if (totalLegendas === 0) {
    sSel.style.display = "none";
    sSel.innerHTML = "";
    return;
  }

  sSel.style.display = "inline-block";
  sSel.innerHTML = "";

  var optSem = document.createElement("option");
  optSem.value = "";
  optSem.text = "Legenda: Desativada";
  sSel.appendChild(optSem);

  (extSubs || []).forEach(function (s) {
    var o = document.createElement("option");
    o.value = "ext:" + s.idx;
    o.text = "Legenda: " + s.name;
    sSel.appendChild(o);
  });
}

function ativarInterface(data) {
  if (jaIniciou) return;
  jaIniciou = true;

  document.getElementById("movieTitle").innerText = data.name;
  document.getElementById("movieStats").style.color = "#4caf50";
  salvarNoHistorico(data.name, currentMagnet);

  var optMax = document.getElementById("optMaxQuality");
  if (optMax) {
    optMax.text = "Qualidade Máxima (" + (data.maxQuality || "Original") + ")";
  }

  totalDurationSec = data.duration || 7200;
  var sl = document.getElementById("seekSlider");
  sl.max = totalDurationSec;
  sl.value = 0;
  document.getElementById("duracaoTotalLabel").innerText = "Duração Total do Filme: " + formatarTempo(totalDurationSec) + " (" + Math.round(totalDurationSec / 60) + " min)";
  document.getElementById("seekBox").style.display = "flex";

  preencherSeletoresReais(data.audios, data.subs, data.extSubs);

  document.getElementById("controles").style.display = "flex";
  tocar(0);
}

function avaliarQualidadeAutomatica(speedMB) {
  var qSel = document.getElementById("qualitySel");
  if (!qSel || qSel.value !== "auto" || !jaIniciou) return;

  var desejada = "1080";
  if (speedMB >= 2.5) desejada = "max";
  else if (speedMB >= 1.2) desejada = "1080";
  else if (speedMB >= 0.5) desejada = "720";
  else desejada = "480";

  var optAuto = document.getElementById("optAutoQuality");
  var labelRes = desejada === "max" ? "Máxima" : desejada + "p";
  if (optAuto) optAuto.text = "Automático (" + labelRes + ")";

  if (desejada !== autoQualityAtual) {
    baixaVelocidadeCont++;
    if (baixaVelocidadeCont >= 3) {
      baixaVelocidadeCont = 0;
      autoQualityAtual = desejada;
      var tempoAtual = currentOffset + playerEl.currentTime;
      tocar(Math.floor(tempoAtual));
    }
  } else {
    baixaVelocidadeCont = 0;
  }
}

function iniciarFilme() {
  currentMagnet = document.getElementById("magnet").value.trim();
  if (!currentMagnet || !currentMagnet.startsWith("magnet:?")) {
    alert("Cole um link Magnet válido do uTorrent (começando com magnet:?)!");
    return;
  }
  jaIniciou = false;
  autoQualityAtual = "max";
  baixaVelocidadeCont = 0;

  document.getElementById("movieTitle").innerText = "Conectando na rede BitTorrent...";
  document.getElementById("movieStats").style.color = "#ffb300";
  document.getElementById("movieStats").innerText = "Procurando peers e trackers...";

  if (statusTimer) clearInterval(statusTimer);
  statusTimer = setInterval(function () {
    fetch("/status?magnet=" + encodeURIComponent(currentMagnet))
      .then(function (r) { return r.json(); })
      .then(function (s) {
        var speedNum = parseFloat(s.speed || "0");
        document.getElementById("movieStats").innerText = "Status: " + s.status + " | Peers conectados: " + s.peers + " | Velocidade: " + s.speed + " MB/s";

        if (s.status === "pronto" && !jaIniciou) {
          fetch("/info?magnet=" + encodeURIComponent(currentMagnet))
            .then(function (res) { return res.json(); })
            .then(function (d) { if (!d.error) ativarInterface(d); });
        }

        if (jaIniciou) {
          avaliarQualidadeAutomatica(speedNum);
        }
      })
      .catch(function () {});
  }, 1500);

  fetch("/info?magnet=" + encodeURIComponent(currentMagnet))
    .then(function (r) { return r.json(); })
    .then(function (d) { if (!d.error) ativarInterface(d); })
    .catch(function () {});
}

function tocar(startSec) {
  startSec = startSec || 0;
