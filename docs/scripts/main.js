(() => {
  const nav = document.querySelector('#links');
  const toggle = document.querySelector('#toggle');
  const compact = window.matchMedia('(max-width: 900px)');
  function showMenu(open) {
    if (compact.matches && toggle.nextElementSibling !== nav) toggle.after(nav);
    if (!compact.matches && nav.previousElementSibling !== document.querySelector('.wordmark')) {
      document.querySelector('.wordmark').after(nav);
    }
    toggle.hidden = !compact.matches;
    nav.hidden = compact.matches && !open;
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.addEventListener('click', () => showMenu(nav.hidden));
  nav.addEventListener('click', () => showMenu(false));
  document.querySelector('header').addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && compact.matches && !nav.hidden) {
      showMenu(false);
      toggle.focus();
    }
  });
  compact.addEventListener('change', () => showMenu(false));
  showMenu(false);

  const slider = document.querySelector('.slider');
  const hero = document.querySelector('#hero-image');
  const slides = [
    ['now-playing', 'Now Playing', hero.alt],
    ['cover-flow', 'Cover Flow', 'Browsing album covers with the silver player'],
    ['synchronized-lyrics', 'Lyrics', 'Timestamped lyrics with timing controls'],
  ];
  let current = 0;
  slider.querySelectorAll('button').forEach((button, index) => {
    button.addEventListener('click', () => {
      current = (current + (index ? 1 : -1) + slides.length) % slides.length;
      const [file, title, alt] = slides[current];
      hero.src = 'screenshots/' + file + '.webp';
      hero.alt = alt;
      slider.querySelector('b').textContent = '0' + (current + 1);
      slider.querySelector('span').lastChild.textContent = ' ' + title;
    });
  });
  slider.hidden = false;

  const feature = document.querySelector('.feature-photo img');
  document.querySelectorAll('.topics details').forEach((item) => {
    item.addEventListener('toggle', () => {
      if (!item.open) return;
      feature.src = 'screenshots/' + item.dataset.image + '.webp';
      feature.alt = 'Rewind screen for ' + item.querySelector('summary').textContent;
    });
  });
})();
