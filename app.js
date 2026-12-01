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
