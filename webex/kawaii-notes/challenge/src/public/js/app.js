if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/static/js/sw.js').catch(function () {});
}

document.addEventListener('DOMContentLoaded', function () {
  var searchInput = document.querySelector('.search-input');
  if (searchInput) {
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        var q = this.value.trim();
        if (q) {
          this.closest('form').submit();
        } else {
          e.preventDefault();
        }
      }
    });
  }

  var shareBtn = document.getElementById('share-btn');
  if (shareBtn) {
    shareBtn.addEventListener('click', function () {
      var noteId = this.dataset.noteId;
      fetch('/note/' + noteId + '/share', { method: 'POST' })
        .then(function (r) { return r.json(); })
        .then(function (data) {
          if (data.url) {
            var link = window.location.origin + data.url;
            if (navigator.clipboard) {
              navigator.clipboard.writeText(link).then(function () {
                shareBtn.textContent = 'Copied!';
                setTimeout(function () { shareBtn.textContent = 'Share'; }, 2000);
              });
            } else {
              prompt('Share link:', link);
            }
          }
        })
        .catch(function () {});
    });
  }

  var tagContainer = document.getElementById('note-tags');
  if (tagContainer) {
    fetch('/api/tags')
      .then(function (r) { return r.json(); })
      .then(function (tags) {
        if (!tags.length) return;
        tags.forEach(function (tag) {
          var chip = document.createElement('span');
          chip.className = 'tag-chip';
          chip.style.backgroundColor = tag.color;
          chip.textContent = tag.name;
          tagContainer.appendChild(chip);
        });
      })
      .catch(function () {});
  }

  document.querySelectorAll('.result-card').forEach(function (c) {
    c.addEventListener('mouseenter', function () { c.classList.add('hover'); });
    c.addEventListener('mouseleave', function () { c.classList.remove('hover'); });
  });
});

(function () {
  if (document.prerendering) {
    document.querySelectorAll('[data-cover]').forEach(function (el) {
      el.src = el.dataset.cover;
    });
  }
})();
