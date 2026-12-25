// Aplica o tema antes de desenhar a tela, para não piscar.
(function () {
  var t = null;
  try { t = localStorage.getItem('rrvm.tema'); } catch (e) { /* sem armazenamento */ }
  if (t !== 'claro' && t !== 'escuro') t = matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro';
  document.documentElement.dataset.tema = t;
})();
