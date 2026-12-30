'use strict';
// Reuse the screening-room transport. Keep the access fragment intact when navigating.
(() => {
  const title = document.getElementById('title');
  const menu = document.querySelector('aside');
  const browse = document.getElementById('browse');
  const chapters = document.getElementById('chapters');
  new MutationObserver(() => {
    document.title = title.textContent + ' · Aster Films';
    const reel = document.querySelector('#list').childElementCount === 6;
    if (reel) {
      chapters.textContent = 'Ролики';
      browse.textContent = 'К роликам';
    }
    browse.hidden = false;
  }).observe(title, {childList:true});
  browse.addEventListener('click', () => {
    chapters.click();
    menu.scrollIntoView({block:'start'});
    chapters.focus({preventScroll:true});
  });
})();
