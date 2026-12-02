<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>Torrent Cine Stream HD - Player Online</title>
  <meta name="description" content="Carregue e assista seus links Magnet do uTorrent em alta qualidade direto no navegador.">
  <meta name="google-site-verification" content="lG2Nta1gx94KNAX55Z3K5_UywYaL-BySsCoTSCO7FP8" />
  <link rel="manifest" href="/manifest.json">
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: sans-serif; background: #0b0b0b; color: #fff; display: flex; flex-direction: column; align-items: center; padding: 25px; overflow-x: hidden; }
    .top-bar { display: flex; gap: 10px; width: 100%; max-width: 1000px; margin-bottom: 12px; align-items: center; position: relative; }
    .history-toggle-btn { padding: 12px 16px; border-radius: 6px; border: 1px solid #333; background: #1c1c1c; color: #fff; font-weight: bold; cursor: pointer; font-size: 14px; white-space: nowrap; }
    .history-toggle-btn:hover { background: #2a2a2a; }
    .top-bar input { flex: 1; padding: 12px 15px; border-radius: 6px; border: 1px solid #333; background: #161616; color: #fff; font-size: 14px; }
    .top-bar button.load-btn { padding: 12px 22px; border-radius: 6px; border: none; background: #1976d2; color: #fff; font-weight: bold; cursor: pointer; font-size: 14px; white-space: nowrap; }
    .top-bar button.load-btn:hover { background: #1565c0; }
    .history-backdrop { position: fixed; inset: 0; background: rgba(0,0,0,0.65); z-index: 998; display: none; }
    .history-backdrop.open { display: block; }
    .history-sidebar { position: fixed; top: 0; left: 0; width: 310px; max-width: 85vw; height: 100vh; background: #141414; border-right: 1px solid #2b2b2b; z-index: 999; display: flex; flex-direction: column; transform: translateX(-100%); transition: transform 0.28s ease; box-shadow: 6px 0 24px rgba(0,0,0,0.85); }
    .history-sidebar.open { transform: translateX(0); }
    .history-header { padding: 18px 16px; border-bottom: 1px solid #262626; display: flex; justify-content: space-between; align-items: center; background: #181818; }
    .history-header h3 { font-size: 16px; font-weight: bold; color: #fff; }
    .history-close-btn { background: transparent; border: none; color: #aaa; font-size: 20px; cursor: pointer; padding: 2px 6px; }
    .history-list { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
    .history-empty { color: #777; font-size: 13px; text-align: center; padding: 30px 15px; }
    .history-item { background: #1d1d1d; border: 1px solid #2a2a2a; border-radius: 6px; padding: 11px 12px; display: flex; align-items: center; justify-content: space-between; gap: 8px; cursor: pointer; }
    .history-item:hover { background: #262626; border-color: #1976d2; }
    .history-item-name { font-size: 14px; font-weight: 600; color: #f1f1f1; word-break: break-word; flex: 1; }
    .history-del-btn { background: transparent; border: none; color: #777; font-size: 15px; cursor: pointer; padding: 4px 6px; }
    .history-del-btn:hover { color: #e50914; }
    .history-footer { padding: 12px 16px; border-top: 1px solid #262626; background: #181818; }
    .history-clear-btn { width: 100%; padding: 9px; border-radius: 5px; border: 1px solid #333; background: #222; color: #ccc; font-size: 12px; font-weight: bold; cursor: pointer; }
    .history-clear-btn:hover { background: #e50914; color: #fff; }
    .player-wrapper { position: relative; width: 100%; max-width: 1000px; background: #000; border-radius: 8px; overflow: hidden; box-shadow: 0 10px 30px rgba(0,0,0,0.8); display: flex; flex-direction: column; }
    video { width: 100%; display: block; max-height: 75vh; background: #000; cursor: pointer; }
    video::cue { background: rgba(0, 0, 0, 0.75); color: #fff; font-size: 20px; font-family: sans-serif; }
    .player-wrapper:fullscreen { max-width: 100vw; width: 100vw; height: 100vh; border-radius: 0; justify-content: center; }
    .player-wrapper:fullscreen video { max-height: 100vh; height: 100vh; }
    .player-wrapper:fullscreen .hud-bottom { position: absolute; bottom: 0; left: 0; right: 0; background: linear-gradient(transparent, rgba(0,0,0,0.92)); transition: opacity 0.35s ease; }
    .player-wrapper:fullscreen.hide-hud { cursor: none; }
    .player-wrapper:fullscreen.hide-hud video { cursor: none; }
    .player-wrapper:fullscreen.hide-hud .hud-bottom { opacity: 0; pointer-events: none; }
    .hud-bottom { background: #141414; border: none; }
    .seek-bar-box { padding: 12px 16px 6px; display: none; flex-direction: column; gap: 8px; }
    .seek-info { display: flex; justify-content: space-between; font-size: 13px; color: #fff; font-weight: 600; }
    .seek-controls { display: flex; align-items: center; gap: 12px; }
    .play-pause-btn { background: #e50914; border: none; color: #fff; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-weight: bold; font-size: 13px; }
    .vol-box { display: flex; align-items: center; gap: 6px; }
    .vol-btn { background: transparent; border: none; color: #fff; font-size: 18px; cursor: pointer; padding: 2px 4px; }
    input[type="range"] { flex: 1; accent-color: #e50914; cursor: pointer; height: 6px; }
    .footer-bar { padding: 8px 16px 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
    .movie-info { display: flex; flex-direction: column; gap: 4px; max-width: 42%; }
    .movie-title { font-size: 16px; color: #fff; font-weight: bold; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .movie-stats { font-size: 12px; color: #4caf50; }
    .right-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .hud-select, .fullscreen-btn { background: rgba(38,38,38,0.9); color: #fff; border: 1px solid rgba(255,255,255,0.2); padding: 7px 12px; border-radius: 5px; font-size: 13px; cursor: pointer; font-weight: bold; }
    @media (max-width: 768px) {
      body { padding: 12px; }
      .top-bar, .footer-bar, .right-controls, #controles { flex-direction: column; align-items: stretch; width: 100%; }
      .top-bar input, .top-bar button, .hud-select, .fullscreen-btn { width: 100%; padding: 12px; font-size: 15px; text-align: center; }
      video { max-height: 45vh; }
      .movie-info { max-width: 100%; }
      .movie-title { white-space: normal; }
      #ad-bottom { min-height: 60px; margin-top: 14px; }
      #ad-bottom iframe { max-width: 100% !important; transform: scale(0.46); transform-origin: center; }
    }
  </style>
</head>
<body>
  <div class="history-backdrop" id="historyBackdrop" onclick="toggleHistorySidebar(false)"></div>
  <aside class="history-sidebar" id="historySidebar">
    <div class="history-header">
      <h3>🎬 Histórico de Uso</h3>
      <button type="button" class="history-close-btn" onclick="toggleHistorySidebar(false)">✕</button>
    </div>
    <div class="history-list" id="historyList">
      <div class="history-empty">Nenhum filme assistido ainda.</div>
    </div>
    <div class="history-footer">
      <button type="button" class="history-clear-btn" onclick="limparTodoHistorico()">🗑 Limpar Histórico</button>
    </div>
  </aside>

  <div class="top-bar">
    <button type="button" class="history-toggle-btn" onclick="toggleHistorySidebar()">☰ Histórico</button>
    <input type="text" id="magnet" placeholder="Digite o nome do filme ou cole o Magnet Link..." onkeydown="if(event.key==='Enter') acaoPrincipal()">
    <button type="button" class="load-btn" onclick="acaoPrincipal()">Buscar / Carregar</button>
    <div id="searchResults" style="display:none; position:absolute; top:52px; left:0; right:0; background:#181818; border:1px solid #333; border-radius:8px; max-height:320px; overflow-y:auto; z-index:900; box-shadow:0 12px 30px rgba(0,0,0,0.9);"></div>
  </div>

  <div class="player-wrapper" id="playerBox" onmousemove="mostrarHud()">
    <video id="player" onclick="togglePlay()" crossorigin="anonymous"></video>
    <div class="hud-bottom">
      <div class="seek-bar-box" id="seekBox">
        <div class="seek-info">
          <span id="tempoAtualLabel">Assistindo: 00:00:00 (0 min)</span>
          <span id="duracaoTotalLabel">Duração Total do Filme: 00:00:00 (0 min)</span>
        </div>
        <div class="seek-controls">
          <button type="button" class="play-pause-btn" id="playBtn" onclick="togglePlay()">⏸ Pausar</button>
          <input type="range" id="seekSlider" min="0" max="7200" value="0" onchange="pularSlider(this.value)" oninput="atualizarPreviewTempo(this.value)">
          <div class="vol-box">
            <button type="button" class="vol-btn" id="volIcon" onclick="toggleMute()" title="Mudo / Som">🔊</button>
            <input type="range" id="volSlider" min="0" max="1" step="0.05" value="1" oninput="mudarVolume(this.value)" style="max-width: 85px;">
          </div>
        </div>
      </div>

      <div class="footer-bar">
        <div class="movie-info">
          <div class="movie-title" id="movieTitle">Nenhum filme carregado</div>
          <div class="movie-stats" id="movieStats">Busque pelo nome acima ou cole um link Magnet</div>
        </div>
        <div class="right-controls">
          <div id="controles" style="display:none; gap:8px; align-items:center;">
            <select id="audioSel" class="hud-select" onchange="tocar(currentOffset)" title="Trocar Áudio"></select>
            <select id="subSel" class="hud-select" onchange="mudarLegenda()" title="Trocar Legenda"><option value="">Sem Legenda</option></select>
            <select id="qualitySel" class="hud-select" onchange="tocar(currentOffset)" title="Qualidade e Resolução">
              <option value="max" id="optMaxQuality">Qualidade Máxima (Original)</option>
              <option value="auto" id="optAutoQuality">Automático (Ajusta pela Internet)</option>
