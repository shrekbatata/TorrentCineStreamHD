var currentMagnet = "", statusTimer = null, totalDurationSec = 7200, currentOffset = 0, jaIniciou = false, hudTimer = null, lastVolume = 1, autoQualityAtual = "1080", baixaVelocidadeCont = 0, HISTORY_KEY = "cine_stream_magnet_history", startOffsetInicial = 0, ultimoSaveProg = 0;

function obterHistorico() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY)) || []; } catch (e) { return []; } }
function salvarNoHistorico(nome, magnet, progressoSec) {
  if (!magnet || !magnet.startsWith("magnet:?")) return;
  var lista = obterHistorico(), existente = lista.find(function (i) { return i.magnet === magnet; });
  var prog = typeof progressoSec === "number" ? progressoSec : (existente ? existente.progress || 0 : 0);
  var tituloFinal = nome || (existente ? existente.name : "Filme Torrent");
  lista = lista.filter(function (i) { return i.magnet !== magnet; });
  lista.unshift({ name: tituloFinal, magnet: magnet, progress: prog, duration: totalDurationSec, date: Date.now() });
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(lista.slice(0, 25))); } catch (e) {}
  renderizarHistorico();
}
function removerDoHistorico(idx, e) { if (e) e.stopPropagation(); var l = obterHistorico(); l.splice(idx, 1); localStorage.setItem(HISTORY_KEY, JSON.stringify(l)); renderizarHistorico(); }
function limparTodoHistorico() { localStorage.removeItem(HISTORY_KEY); renderizarHistorico(); }
function carregarDoHistorico(m, startSec) { document.getElementById("magnet").value = m; toggleHistorySidebar(false); iniciarFilme(startSec || 0); }

function renderizarHistorico() {
  var c = document.getElementById("historyList"); if (!c) return;
  var l = obterHistorico();
  if (!l.length) { c.innerHTML = '<div class="history-empty">Nenhum filme assistido ainda.</div>'; return; }
  c.innerHTML = "";
  l.forEach(function (item, idx) {
    var pct = item.duration ? Math.min(100, Math.round(((item.progress || 0) / item.duration) * 100)) : 0;
    var d = document.createElement("div"); d.className = "history-item"; d.style.flexDirection = "column"; d.style.alignItems = "stretch";
    d.onclick = function () { carregarDoHistorico(item.magnet, item.progress || 0); };
    var top = document.createElement("div"); top.style.display = "flex"; top.style.justifyContent = "space-between"; top.style.alignItems = "center";
    var s = document.createElement("span"); s.className = "history-item-name"; s.innerText = "🎬 " + item.name + (pct > 2 ? " (" + pct + "%)" : "");
    var b = document.createElement("button"); b.type = "button"; b.className = "history-del-btn"; b.innerText = "✕"; b.onclick = function (e) { removerDoHistorico(idx, e); };
    top.appendChild(s); top.appendChild(b); d.appendChild(top);
    if (pct > 0) {
      var bar = document.createElement("div"); bar.style.cssText = "height:4px;background:#333;border-radius:2px;margin-top:6px;overflow:hidden;";
      bar.innerHTML = '<div style="width:' + pct + '%;height:100%;background:#e50914;"></div>';
      d.appendChild(bar);
    }
    c.appendChild(d);
  });
}

function toggleHistorySidebar(f) {
  var s = document.getElementById("historySidebar"), b = document.getElementById("historyBackdrop"); if (!s || !b) return;
  var abrir = typeof f === "boolean" ? f : !s.classList.contains("open");
  if (abrir) { renderizarHistorico(); s.classList.add("open"); b.classList.add("open"); } else { s.classList.remove("open"); b.classList.remove("open"); }
}

function acaoPrincipal() {
  var val = document.getElementById("magnet").value.trim();
  if (!val) return;
  if (val.startsWith("magnet:?")) { document.getElementById("searchResults").style.display = "none"; iniciarFilme(0); return; }
  var box = document.getElementById("searchResults");
  box.style.display = "block"; box.innerHTML = '<div style="padding:14px;color:#ffb300;">🔍 Buscando "' + val + '"...</div>';
  fetch("/search?q=" + encodeURIComponent(val)).then(function (r) { return r.json(); }).then(function (items) {
    if (!items.length) { box.innerHTML = '<div style="padding:14px;color:#aaa;">Nenhum torrent encontrado. Tente o nome em inglês ou cole o Magnet Link.</div>'; return; }
    box.innerHTML = "";
    items.forEach(function (it) {
      var row = document.createElement("div");
      row.style.cssText = "padding:12px 15px;border-bottom:1px solid #2a2a2a;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:10px;";
      row.onmouseover = function () { row.style.background = "#252525"; };
      row.onmouseout = function () { row.style.background = "transparent"; };
      row.innerHTML = '<span style="font-weight:bold;color:#fff;font-size:14px;">🎬 ' + it.title + '</span><span style="color:#4caf50;font-size:12px;white-space:nowrap;">🟢 ' + it.seeds + ' seeds • ' + it.size + '</span>';
      row.onclick = function () { box.style.display = "none"; document.getElementById("magnet").value = it.magnet; iniciarFilme(0); };
      box.appendChild(row);
    });
  }).catch(function () { box.innerHTML = '<div style="padding:14px;color:#e50914;">Erro na busca.</div>'; });
}
function compartilharFilme() {
  if (!currentMagnet) { alert("Carregue um filme primeiro para gerar o link!"); return; }
  var url = window.location.origin + "/?magnet=" + encodeURIComponent(currentMagnet);
  if (navigator.clipboard) navigator.clipboard.writeText(url);
  alert("Link copiado! Cole no WhatsApp para assistir junto:\n\n" + url);
}

function carregarLegendaLocal(file) {
  if (!file) return;
  var reader = new FileReader();
  reader.onload = function (e) {
    var txt = e.target.result;
    if (file.name.toLowerCase().endsWith(".srt")) txt = "WEBVTT\n\n" + txt.replace(/\r+/g, "").replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, "$1.$2");
    var v = document.getElementById("player");
    v.querySelectorAll("track").forEach(function (t) { t.remove(); });
    var tr = document.createElement("track"); tr.kind = "subtitles"; tr.label = file.name; tr.srclang = "pt"; tr.default = true; tr.src = URL.createObjectURL(new Blob([txt], { type: "text/vtt;charset=utf-8" }));
    v.appendChild(tr);
    setTimeout(function () { if (v.textTracks.length) v.textTracks.item(v.textTracks.length - 1).mode = "showing"; }, 100);
  };
  reader.readAsText(file);
}

function formatarTempo(s) { s = Math.floor(s || 0); return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(function (v) { return String(v).padStart(2, "0"); }).join(":"); }
function togglePlay() { var v = document.getElementById("player"), b = document.getElementById("playBtn"); if (v.paused) { v.play(); b.innerText = "⏸ Pausar"; } else { v.pause(); b.innerText = "▶ Tocar"; } }
function mudarVolume(val) { var n = Math.max(0, Math.min(1, Number(val))), v = document.getElementById("player"); v.volume = n; v.muted = (n === 0); if (n > 0) lastVolume = n; document.getElementById("volSlider").value = n; document.getElementById("volIcon").innerText = n === 0 ? "🔇" : (n < 0.5 ? "🔉" : "🔊"); }
function toggleMute() { var v = document.getElementById("player"); if (v.muted || v.volume === 0) mudarVolume(lastVolume || 1); else { lastVolume = v.volume || 1; mudarVolume(0); } }
function mostrarHud() { var box = document.getElementById("playerBox"); if (!box) return; box.classList.remove("hide-hud"); clearTimeout(hudTimer); if (document.fullscreenElement) hudTimer = setTimeout(function () { box.classList.add("hide-hud"); }, 3000); }
function toggleFullscreen() { var box = document.getElementById("playerBox"); if (!document.fullscreenElement) box.requestFullscreen(); else document.exitFullscreen(); }
function atualizarPreviewTempo(val) { document.getElementById("tempoAtualLabel").innerText = "Pular para: " + formatarTempo(val) + " (" + Math.floor(val / 60) + " min)"; }
function pularSlider(val) { tocar(Number(val)); }

function preencherSeletoresReais(audios, subs, extSubs) {
  var aSel = document.getElementById("audioSel"), cur = aSel.value;
  if (audios && audios.length) { aSel.innerHTML = ""; audios.forEach(function (a) { var o = document.createElement("option"); o.value = a.index; o.text = a.lang; aSel.appendChild(o); }); if (cur) aSel.value = cur; }
  var sSel = document.getElementById("subSel");
  if (!extSubs || !extSubs.length) { sSel.style.display = "none"; sSel.innerHTML = ""; return; }
  sSel.style.display = "inline-block"; sSel.innerHTML = '<option value="">Legenda: Desativada</option>';
  extSubs.forEach(function (s) { var o = document.createElement("option"); o.value = "ext:" + s.idx; o.text = "Legenda: " + s.name; sSel.appendChild(o); });
}

function ativarInterface(data) {
  if (jaIniciou) return; jaIniciou = true;
  document.getElementById("movieTitle").innerText = data.name; document.getElementById("movieStats").style.color = "#4caf50";
  totalDurationSec = data.duration || 7200;
  salvarNoHistorico(data.name, currentMagnet, startOffsetInicial);
  var optMax = document.getElementById("optMaxQuality"); if (optMax) optMax.text = "Qualidade Máxima (" + (data.maxQuality || "Original") + ")";
  var sl = document.getElementById("seekSlider"); sl.max = totalDurationSec; sl.value = startOffsetInicial;
  document.getElementById("duracaoTotalLabel").innerText = "Duração Total: " + formatarTempo(totalDurationSec) + " (" + Math.round(totalDurationSec / 60) + " min)";
  document.getElementById("seekBox").style.display = "flex"; preencherSeletoresReais(data.audios, data.subs, data.extSubs); document.getElementById("controles").style.display = "flex";
  tocar(startOffsetInicial);
}

function avaliarQualidadeAutomatica(speedMB) {
  var qSel = document.getElementById("qualitySel"), p = document.getElementById("player"); if (!qSel || qSel.value !== "auto" || !jaIniciou) return;
  var des = speedMB >= 2.5 ? "max" : (speedMB >= 1.2 ? "1080" : (speedMB >= 0.5 ? "720" : "480"));
  var opt = document.getElementById("optAutoQuality"); if (opt) opt.text = "Automático (" + (des === "max" ? "Máxima" : des + "p") + ")";
  if (des !== autoQualityAtual) { if (++baixaVelocidadeCont >= 3) { baixaVelocidadeCont = 0; autoQualityAtual = des; tocar(Math.floor(currentOffset + p.currentTime)); } } else baixaVelocidadeCont = 0;
}

function iniciarFilme(resumeSec) {
  currentMagnet = document.getElementById("magnet").value.trim();
  if (!currentMagnet || !currentMagnet.startsWith("magnet:?")) { alert("Cole um link Magnet válido do uTorrent!"); return; }
  startOffsetInicial = resumeSec || 0; jaIniciou = false; autoQualityAtual = "max"; baixaVelocidadeCont = 0;
  document.getElementById("movieTitle").innerText = "Conectando na rede BitTorrent..."; document.getElementById("movieStats").style.color = "#ffb300"; document.getElementById("movieStats").innerText = "Procurando peers e trackers...";
  if (statusTimer) clearInterval(statusTimer);
  statusTimer = setInterval(function () {
    fetch("/status?magnet=" + encodeURIComponent(currentMagnet)).then(function (r) { return r.json(); }).then(function (s) {
      document.getElementById("movieStats").innerText = "Status: " + s.status + " | Peers conectados: " + s.peers + " | Velocidade: " + s.speed + " MB/s";
      if (s.status === "pronto" && !jaIniciou) fetch("/info?magnet=" + encodeURIComponent(currentMagnet)).then(function (res) { return res.json(); }).then(function (d) { if (!d.error) ativarInterface(d); });
      if (jaIniciou) avaliarQualidadeAutomatica(parseFloat(s.speed || "0"));
    }).catch(function () {});
  }, 1500);
  fetch("/info?magnet=" + encodeURIComponent(currentMagnet)).then(function (r) { return r.json(); }).then(function (d) { if (!d.error) ativarInterface(d); }).catch(function () {});
}

function tocar(startSec) {
  startSec = startSec || 0; currentOffset = startSec;
  var audio = document.getElementById("audioSel").value || 1, selQ = document.getElementById("qualitySel").value || "max", q = selQ === "auto" ? autoQualityAtual : selQ;
  var v = document.getElementById("player"); v.src = "/stream?magnet=" + encodeURIComponent(currentMagnet) + "&audio=" + audio + "&quality=" + q + "&start=" + startSec; v.load(); v.play();
  document.getElementById("playBtn").innerText = "⏸ Pausar"; mudarLegenda();
}

function mudarLegenda() {
  var val = document.getElementById("subSel").value, v = document.getElementById("player");
  v.querySelectorAll("track").forEach(function (t) { t.remove(); });
  for (var j = 0; j < v.textTracks.length; j++) v.textTracks.item(j).mode = "disabled";
  if (!val) return;
  var tr = document.createElement("track"); tr.kind = "subtitles"; tr.label = "Legenda Ativa"; tr.srclang = "pt"; tr.default = true;
  tr.src = "/sub?magnet=" + encodeURIComponent(currentMagnet) + "&extIdx=" + val.split(":").at(1) + "&start=" + currentOffset + "&t=" + Date.now();
  tr.addEventListener("load", function () { if (v.textTracks.length) v.textTracks.item(v.textTracks.length - 1).mode = "showing"; });
  v.appendChild(tr);
}

document.addEventListener("keydown", function (e) {
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
  var p = document.getElementById("player"); if (!p || !currentMagnet) return;
  if (e.code === "Space") { e.preventDefault(); togglePlay(); }
  else if (e.code === "ArrowRight") pularSlider(Math.min(totalDurationSec, Math.floor(currentOffset + p.currentTime + 15)));
  else if (e.code === "ArrowLeft") pularSlider(Math.max(0, Math.floor(currentOffset + p.currentTime - 15)));
  else if (e.key.toLowerCase() === "f") toggleFullscreen();
  else if (e.key.toLowerCase() === "m") toggleMute();
});

window.addEventListener("DOMContentLoaded", function () {
  renderizarHistorico();
  var p = document.getElementById("player");
  if (p) p.addEventListener("timeupdate", function () {
    var r = Math.floor(currentOffset + p.currentTime);
    document.getElementById("tempoAtualLabel").innerText = "Assistindo: " + formatarTempo(r) + " (" + Math.floor(r / 60) + " min)";
    if (totalDurationSec > 0) document.getElementById("seekSlider").value = Math.min(totalDurationSec, r);
    if (r - ultimoSaveProg >= 10) { ultimoSaveProg = r; salvarNoHistorico(null, currentMagnet, r); }
  });
  var m = new URLSearchParams(window.location.search).get("magnet");
  if (m && m.startsWith("magnet:?")) { document.getElementById("magnet").value = m; iniciarFilme(0); }
});
