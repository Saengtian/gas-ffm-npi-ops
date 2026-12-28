(function () {
  'use strict';

  var root = document.documentElement;
  var i18n = {};
  var i18nNode = document.getElementById('doc-i18n');
  if (i18nNode) {
    try {
      i18n = JSON.parse(i18nNode.textContent || '{}');
    } catch (e) {
      i18n = {};
    }
  }
  var text = function (key, fallback) {
    return Object.prototype.hasOwnProperty.call(i18n, key) && i18n[key] ? i18n[key] : fallback;
  };
  // Apps Script pages inline each clip once in a JSON map; static pages keep file paths.
  var videoData = {};
  var videoDataNode = document.getElementById('doc-video-map');
  if (videoDataNode) {
    try {
      var parsedVideoData = JSON.parse(videoDataNode.textContent || '{}');
      Object.keys(parsedVideoData).forEach(function (key) {
        var value = parsedVideoData[key];
        videoData[key] = Array.isArray(value) ? value.join('') : value;
      });
    } catch (e) {
      videoData = {};
    }
  }

  // Theme toggle, shared with the app's localStorage key.
  var themeButton = document.getElementById('theme-toggle');
  if (themeButton) {
    themeButton.setAttribute('aria-pressed', root.classList.contains('dark') ? 'true' : 'false');
    themeButton.addEventListener('click', function () {
      var dark = !root.classList.contains('dark');
      root.classList.toggle('dark', dark);
      themeButton.setAttribute('aria-pressed', dark ? 'true' : 'false');
      try {
        localStorage.setItem('ffm-theme', dark ? 'dark' : 'light');
      } catch (e) {}
    });
  }

  var printButton = document.getElementById('print-doc');
  if (printButton) {
    printButton.addEventListener('click', function () {
      window.print();
    });
  }

  // Mobile contents drawer.
  var tocToggle = document.getElementById('toc-toggle');
  var sidebar = document.getElementById('toc');
  if (tocToggle && sidebar) {
    tocToggle.addEventListener('click', function () {
      var open = !document.body.classList.contains('toc-open');
      document.body.classList.toggle('toc-open', open);
      tocToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    sidebar.addEventListener('click', function (event) {
      if (event.target.closest && event.target.closest('a') && window.innerWidth <= 980) {
        document.body.classList.remove('toc-open');
        tocToggle.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('click', function (event) {
      if (
        window.innerWidth <= 980 &&
        document.body.classList.contains('toc-open') &&
        !sidebar.contains(event.target) &&
        !tocToggle.contains(event.target)
      ) {
        document.body.classList.remove('toc-open');
        tocToggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  // Reading progress and back-to-top.
  var progressFill = document.getElementById('reading-progress-fill');
  var backToTop = document.getElementById('back-to-top');
  var ticking = false;
  function updateScrollUi() {
    ticking = false;
    var doc = document.documentElement;
    var max = doc.scrollHeight - window.innerHeight;
    var ratio = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
    if (progressFill) progressFill.style.width = (ratio * 100).toFixed(2) + '%';
    if (backToTop) backToTop.classList.toggle('is-visible', window.scrollY > 520);
  }
  window.addEventListener(
    'scroll',
    function () {
      if (!ticking) {
        ticking = true;
        window.requestAnimationFrame(updateScrollUi);
      }
    },
    { passive: true }
  );
  window.addEventListener('resize', updateScrollUi);
  updateScrollUi();
  if (backToTop) {
    backToTop.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Copy buttons on code blocks.
  var copyButtons = Array.prototype.slice.call(document.querySelectorAll('[data-copy]'));
  copyButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var card = button.closest('.code-card');
      var code = card ? card.querySelector('code') : null;
      if (!code) return;
      var value = code.textContent || '';
      var done = function () {
        button.textContent = text('copied', 'Copied');
        window.setTimeout(function () {
          button.textContent = text('copy', 'Copy');
        }, 1400);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(value).then(done, function () {
          fallbackCopy(value);
          done();
        });
      } else {
        fallbackCopy(value);
        done();
      }
    });
  });
  function fallbackCopy(value) {
    var area = document.createElement('textarea');
    area.value = value;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try {
      document.execCommand('copy');
    } catch (e) {}
    area.remove();
  }

  // In-page search filters the document sections and the table of contents.
  var searchInput = document.getElementById('doc-search');
  var sections = Array.prototype.slice.call(document.querySelectorAll('.doc-section'));
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc-link'));
  var searchEmpty = document.getElementById('search-empty');
  var tocEmpty = document.getElementById('toc-empty');
  if (searchInput && sections.length) {
    var runSearch = function () {
      var raw = searchInput.value.trim();
      var query = raw.toLowerCase();
      if (!query) {
        sections.forEach(function (section) {
          section.hidden = false;
        });
        tocLinks.forEach(function (link) {
          link.hidden = false;
        });
        if (searchEmpty) searchEmpty.hidden = true;
        if (tocEmpty) tocEmpty.hidden = true;
        return;
      }
      var visibleSections = 0;
      var visibleIds = {};
      sections.forEach(function (section) {
        var match = (section.textContent || '').toLowerCase().indexOf(query) !== -1;
        section.hidden = !match;
        if (match) {
          visibleSections += 1;
          visibleIds[section.getAttribute('data-section') || ''] = true;
        }
      });
      tocLinks.forEach(function (link) {
        var target = link.getAttribute('href').replace(/^#/, '');
        var section = document.getElementById(target);
        var owner = section ? section.closest('.doc-section') : null;
        var show = owner
          ? Boolean(visibleIds[owner.getAttribute('data-section') || ''])
          : Boolean(visibleIds[target]);
        link.hidden = !show;
      });
      if (searchEmpty) {
        searchEmpty.hidden = visibleSections > 0;
        searchEmpty.textContent = visibleSections
          ? ''
          : text('noResults', 'No sections match “{q}”. Try a shorter word.').replace('{q}', raw);
      }
      if (tocEmpty) tocEmpty.hidden = visibleSections > 0;
    };
    searchInput.addEventListener('input', runSearch);
    searchInput.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        searchInput.value = '';
        runSearch();
        searchInput.blur();
      }
      if (event.key === 'Enter') {
        var first = sections.filter(function (section) {
          return !section.hidden;
        })[0];
        if (first) {
          var heading = first.querySelector('h2, h3');
          if (heading) heading.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  }
  document.addEventListener('keydown', function (event) {
    if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!searchInput) return;
    event.preventDefault();
    searchInput.focus();
    searchInput.select();
  });

  // Active table-of-contents entry follows the visible heading.
  var headings = Array.prototype.slice.call(document.querySelectorAll('.doc-body h2[id], .doc-body h3[id]'));
  if (headings.length && tocLinks.length) {
    var setActiveToc = function () {
      var offset = 110;
      var active = headings[0];
      headings.forEach(function (heading) {
        if (heading.getBoundingClientRect().top <= offset) active = heading;
      });
      tocLinks.forEach(function (link) {
        var on = link.getAttribute('href') === '#' + active.id;
        link.classList.toggle('is-active', on);
        if (on) {
          link.setAttribute('aria-current', 'location');
          if (window.innerWidth > 980) {
            var top = link.offsetTop;
            var height = sidebar ? sidebar.clientHeight : 0;
            if (sidebar && (top < sidebar.scrollTop + 40 || top > sidebar.scrollTop + height - 60)) {
              sidebar.scrollTop = Math.max(0, top - height / 2);
            }
          }
        } else {
          link.removeAttribute('aria-current');
        }
      });
    };
    window.addEventListener(
      'scroll',
      function () {
        window.requestAnimationFrame(setActiveToc);
      },
      { passive: true }
    );
    setActiveToc();
  }

  // VDO training: real screen-recording chapters with transcript fallback.
  var vdoCard = document.querySelector('[data-vdo]');
  if (vdoCard) {
    var vdoVideo = vdoCard.querySelector('.vdo-real-video');
    var vdoButtons = Array.prototype.slice.call(vdoCard.querySelectorAll('[data-vdo-chapter]'));
    var vdoTitle = vdoCard.querySelector('[data-vdo-title]');
    var vdoCaption = vdoCard.querySelector('[data-vdo-caption]');
    var vdoStep = vdoCard.querySelector('[data-vdo-step]');
    var vdoPrev = vdoCard.querySelector('[data-vdo-prev]');
    var vdoNext = vdoCard.querySelector('[data-vdo-next]');
    var vdoIndex = 0;
    var pad2 = function (value) {
      return String(value).padStart(2, '0');
    };
    var selectChapter = function (target, autoplay) {
      if (!vdoVideo || !vdoButtons.length || target < 0 || target >= vdoButtons.length) return;
      var button = vdoButtons[target];
      var rawSrc = (button.getAttribute('data-video-src') || '').trim();
      var src = videoData[rawSrc] || rawSrc;
      if (!src) return;
      vdoIndex = target;
      var source = vdoVideo.querySelector('source');
      if (source) source.src = src;
      else vdoVideo.src = src;
      vdoVideo.load();
      if (autoplay) {
        var playPromise = vdoVideo.play();
        if (playPromise && typeof playPromise.catch === 'function') playPromise.catch(function () {});
      }
      var title = button.getAttribute('data-vdo-title') || '';
      var caption = button.getAttribute('data-vdo-caption') || '';
      if (vdoTitle) vdoTitle.textContent = title;
      if (vdoCaption) vdoCaption.textContent = caption;
      if (vdoStep) vdoStep.textContent = pad2(target + 1) + ' / ' + pad2(vdoButtons.length);
      vdoVideo.setAttribute('aria-label', title + ' · training video');
      vdoButtons.forEach(function (chapterButton, chapterIndex) {
        var selected = chapterIndex === target;
        chapterButton.setAttribute('aria-selected', selected ? 'true' : 'false');
        chapterButton.tabIndex = selected ? 0 : -1;
      });
      if (vdoPrev) vdoPrev.disabled = target === 0;
      if (vdoNext) vdoNext.disabled = target === vdoButtons.length - 1;
    };
    vdoButtons.forEach(function (button, buttonIndex) {
      button.addEventListener('click', function () {
        selectChapter(buttonIndex, true);
      });
    });
    if (vdoPrev) {
      vdoPrev.addEventListener('click', function () {
        selectChapter(vdoIndex - 1, true);
      });
    }
    if (vdoNext) {
      vdoNext.addEventListener('click', function () {
        selectChapter(vdoIndex + 1, true);
      });
    }
    selectChapter(0, false);
  }
})();
