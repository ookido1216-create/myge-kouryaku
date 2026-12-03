/* Daily monster fortune; uses the live pet catalogue and its existing images. */
(function () {
  'use strict';
  const storageKey = 'myge-cf3-fortune-v1';
  const sharePage = 'https://myge-kouryaku.pages.dev/cf3#fortune';
  const dailyTips = [
    '今日は新しいステージに挑戦してみましょう。',
    'お気に入りのペットと冒険してみましょう。',
    '今日は依頼を一つずつ進めてみましょう。',
    '気になる素材を集めて、次の冒険に備えましょう。',
    'いつもと違うステージを探索してみましょう。',
    '今日はのんびりペットを育ててみましょう。'
  ];
  let memoryResult = null;
  const day = () => new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
  function pool(pets) {
    const entries = new Map();
    for (const pet of pets || []) {
      if (!pet.id || !pet.name || typeof pet.image !== 'string' || !pet.image.trim()) continue;
      if (/^(不明|未確認|未判明|未知|[?？])/.test(pet.name.trim())) continue;
      const key = pet.name.normalize('NFKC').trim();
      const previous = entries.get(key);
      if (!previous || (pet.gachaExclusive === true && previous.gachaExclusive !== true)) entries.set(key, pet);
    }
    return [...entries.values()];
  }
  function loadResult() {
    try {
      const stored = JSON.parse(localStorage.getItem(storageKey));
      if (stored && stored.date === day()) return stored;
    } catch (_) {}
    return memoryResult && memoryResult.date === day() ? memoryResult : null;
  }
  function saveResult(result) {
    memoryResult = result;
    try { localStorage.setItem(storageKey, JSON.stringify(result)); } catch (_) {}
  }
  function node(tag, text, cls) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (cls) element.className = cls;
    return element;
  }
  function imageWorks(pet) {
    return new Promise(resolve => {
      const img = new Image();
      const timer = setTimeout(() => resolve(false), 6000);
      const done = value => { clearTimeout(timer); resolve(value); };
      img.onload = () => done(img.naturalWidth > 0);
      img.onerror = () => done(false);
      img.src = pet.image;
    });
  }
  function shareLink(pet) {
    const lucky = pet.gachaExclusive === true;
    const text = '今日の魔物占いは' + (lucky ? '大吉！' : '吉！') + '\nラッキーペットは「' + pet.name + '」でした！' + (lucky ? '\nペットガチャ限定の魔物が出ました！' : '') + '\nあなたの今日の魔物は？';
    const url = new URL('https://twitter.com/intent/tweet');
    url.searchParams.set('text', text);
    url.searchParams.set('hashtags', 'チビファンタジー3,マイゲ攻略,魔物占い');
    url.searchParams.set('url', sharePage);
    return url.href;
  }
  function render(root, pets) {
    const candidates = pool(pets);
    const section = node('section', '', 'entry fortune-panel');
    const intro = node('p', '今日のラッキーペットを占ってみましょう！');
    const badge = node('span', '占い限定・1日1回', 'fortune-eyebrow');
    const headline = node('h2', 'どの魔物に出会えるかな？');
    const hint = node('p', 'ペットガチャ限定の魔物が出ると大吉です！', 'fortune-intro');
    const dateLabel = node('p', '', 'fortune-date');
    const updateDate = () => { dateLabel.textContent = day().replace(/-/g, '/') + '（日本時間）'; };
    updateDate();
    const capsule = node('div', '🔮', 'fortune-orb');
    capsule.setAttribute('aria-hidden', 'true');
    const count = node('p', '画像確認済みのペット ' + candidates.length + '種類から抽選', 'fortune-count');
    const drawButton = node('button', '今日の占いを引く', 'fortune-draw');
    drawButton.type = 'button';
    const result = node('div', '', 'fortune-result');
    result.hidden = true;
    result.setAttribute('aria-live', 'polite');
    const status = node('p', '', 'fortune-status');
    status.setAttribute('role', 'status');
    const details = node('p', '無料で楽しめる非公式のお遊び占いです。日本時間の0時に更新され、同じブラウザでは1日1回引けます。ゲーム内でペットを入手する機能ではありません。', 'fortune-note');
    section.append(badge, dateLabel, intro, headline, hint, capsule, count, drawButton, status, result, details);
    root.append(node('h1', '🔮 今日の魔物占い'), section);

    function showResult(pet, tipIndex) {
      const lucky = pet.gachaExclusive === true;
      capsule.hidden = true;
      drawButton.hidden = true;
      hint.hidden = true;
      headline.textContent = '今日のラッキーペット';
      result.hidden = false;
      result.classList.toggle('fortune-lucky', lucky);
      result.replaceChildren();
      result.append(node('span', lucky ? '✨ 大吉 ✨' : '吉', 'fortune-rank'));
      if (lucky) result.append(node('p', 'ペットガチャ限定の魔物が出ました！', 'fortune-special'));
      const img = node('img', '', 'fortune-pet-image');
      img.src = pet.image;
      img.alt = pet.name;
      img.width = 132;
      img.height = 127;
      result.append(img, node('h3', pet.name, 'fortune-name'));
      result.append(node('p', dailyTips[tipIndex] || dailyTips[0], 'fortune-tip'));
      const petLink = node('a', 'ペットの詳細を見る', 'fortune-pet-link');
      petLink.href = '#' + encodeURIComponent(pet.id);
      const share = node('a', '𝕏 でつぶやいてみよう！', 'fortune-share');
      share.href = shareLink(pet);
      share.target = '_blank';
      share.rel = 'noopener noreferrer';
      share.addEventListener('click', () => window.CF3Analytics?.event('fortune_share_x', {pet_name: pet.name}));
      result.append(petLink, share, node('p', '明日も占いに来てくださいね。', 'fortune-note'));
      status.textContent = '';
    }
    async function draw() {
      if (drawButton.disabled) return;
      drawButton.disabled = true;
      updateDate();
      const drawDay = day();
      status.textContent = '今日の魔物を占っています…';
      capsule.classList.add('fortune-spinning');
      let remaining = [...candidates];
      const saved = loadResult();
      if (saved) {
        const savedPet = remaining.find(p => p.id === saved.id);
        if (savedPet && await imageWorks(savedPet)) {
          capsule.classList.remove('fortune-spinning');
          showResult(savedPet, saved.tip);
          return;
        }
        remaining = remaining.filter(p => p.id !== saved.id);
      }
      while (remaining.length) {
        const index = Math.floor(Math.random() * remaining.length);
        const [pet] = remaining.splice(index, 1);
        const revealDelay = remaining.length === candidates.length - 1 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const [loaded] = await Promise.all([imageWorks(pet), revealDelay ? new Promise(resolve => setTimeout(resolve, 550)) : Promise.resolve()]);
        if (!loaded) continue;
        // Do not store yesterday's draw if the clock passes midnight during loading.
        if (drawDay !== day()) {
          capsule.classList.remove('fortune-spinning');
          drawButton.disabled = false;
          updateDate();
          status.textContent = '日付が変わりました。もう一度引いてください。';
          return;
        }
        const tip = Math.floor(Math.random() * dailyTips.length);
        saveResult({date: drawDay, id: pet.id, tip});
        window.CF3Analytics?.event('fortune_draw', {pet_name: pet.name});
        capsule.classList.remove('fortune-spinning');
        showResult(pet, tip);
        return;
      }
      capsule.classList.remove('fortune-spinning');
      status.textContent = '画像を読み込めませんでした。時間をおいて再度お試しください。';
      drawButton.disabled = false;
    }
    drawButton.addEventListener('click', draw);
    if (!candidates.length) {
      drawButton.disabled = true;
      status.textContent = '画像付きペットの情報を読み込めませんでした。';
    } else if (loadResult()) {
      draw();
    }
  }
  window.CF3Fortune = {render};
})();