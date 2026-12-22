// Points at the iPad's own camera, whichever way the iPad is turned. Plain code, so older iPads can run it.
// "base" is the edge the camera is on when the iPad stands upright: 0 top, 1 right, 2 bottom, 3 left.
var CamSide = {
  names: ['top', 'right', 'bottom', 'left'],
  turns: function () { var a = typeof window.orientation === 'number' ? window.orientation : screen.orientation ? screen.orientation.angle : 0; return ((a / 90) % 4 + 4) % 4; },
  guess: function () { // iPads with the camera on the long edge, by screen size; the size shared by both kinds follows each app's own iPad
    var s = Math.min(screen.width, screen.height) + 'x' + Math.max(screen.width, screen.height);
    return s === '834x1210' || s === '1032x1376' || (s === '820x1180' && window.CAM_820 === 1) ? 1 : 0; },
  base: function (saved) { return saved === 0 || saved === 1 || saved === 2 || saved === 3 ? saved : CamSide.guess(); },
  edge: function (saved) { return CamSide.names[(CamSide.base(saved) - CamSide.turns() + 4) % 4]; },
  ask: function (done) { // tap the arrow nearest the camera
    var o = document.createElement('div'); o.id = 'camAsk'; o.innerHTML = '<p>Tap the arrow closest to this iPad\'s camera</p>';
    CamSide.names.forEach(function (n, i) { var b = document.createElement('button'); b.className = n; b.setAttribute('aria-label', 'The camera is on the ' + n); b.innerHTML = '<svg viewBox="0 0 100 110"><path d="M50 6 92 52H66v52H34V52H8z"/></svg>'; b.onclick = function () { o.parentNode.removeChild(o); done((i + CamSide.turns()) % 4); }; o.appendChild(b); });
    document.body.appendChild(o); }
};
