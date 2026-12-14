(() => {
  const defaults = { mode: 'gift', layers: 5, message: '늘 고맙고, 네가 최고야!', postscript: '', sender: '장난꾸러기', paint: 'red' };
  const paintColors = { red: '--paint-red', pink: '--paint-pink', blue: '--paint-blue', green: '--paint-green', yellow: '--paint-yellow' };
  const quotes = [
    '안에 또 뭐가 있을까요?',
    '포장은 정성껏 했답니다.',
    '선물이 조금 수줍어하네요.',
    '좋은 일은 천천히 오는 법!',
    '열어 보는 솜씨가 제법인데요.'
  ];
  const phraseLibrary = {
    thanks: ['늘 고맙고, 네가 최고야!', '내 편이 되어 줘서 고마워.', '너랑 있으면 평범한 날도 재밌어.'],
    birthday: ['생일 축하해! 오늘은 네가 주인공이야.', '맛있는 거 많이 먹고 행복한 하루 보내!', '올해도 신나는 일만 가득하길!'],
    cheer: ['천천히 가도 괜찮아. 계속 응원할게.', '너는 생각보다 훨씬 잘하고 있어.', '오늘의 너도 충분히 멋져!'],
    prank: ['선물은 없어. 대신 이 메시지를 줄게!', '여기까지 열었으니 이제 웃어 줘!', '배송비는 네 웃음으로 받을게.']
  };
  let phraseCategory = 'thanks';
  let hasSharedCard = false;
  let card = readCard();
  let remaining = card.layers;
  let currentPaint = card.paint;
  let soundEnabled = false;
  let audioContext;
  let splashes = [];
  let hitPercent = 0;
  let canvasWidth = 0;
  let canvasHeight = 0;
  let dpr = 1;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const dialog = $('#createDialog');
  const paintCanvas = $('#paintCanvas');
  const paintCtx = paintCanvas.getContext('2d');
  const maskCanvas = document.createElement('canvas');
  const textCanvas = document.createElement('canvas');
  const maskCtx = maskCanvas.getContext('2d');
  const textCtx = textCanvas.getContext('2d');

  function encodeCard(data) {
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  }

  function readCard() {
    const hash = location.hash.slice(1);
    if (!hash) { hasSharedCard = false; return { ...defaults }; }
    try {
      const binary = atob(hash.replace(/-/g, '+').replace(/_/g, '/'));
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      const decoded = JSON.parse(new TextDecoder().decode(bytes));
      if (!decoded || typeof decoded !== 'object') { hasSharedCard = false; return { ...defaults }; }
      hasSharedCard = true;
      return {
        mode: decoded.mode === 'tomato' ? 'tomato' : 'gift',
        layers: Math.max(5, Math.min(30, Number(decoded.layers) || defaults.layers)),
        message: typeof decoded.message === 'string' ? [...decoded.message].slice(0, 120).join('') : defaults.message,
        postscript: typeof decoded.postscript === 'string' ? [...decoded.postscript].slice(0, 80).join('') : '',
        sender: typeof decoded.sender === 'string' ? [...decoded.sender].slice(0, 24).join('') : defaults.sender,
        paint: Object.keys(paintColors).includes(decoded.paint) ? decoded.paint : defaults.paint
      };
    } catch { hasSharedCard = false; return { ...defaults }; }
  }

  function init() {
    $('#messageInput').value = card.message;
    $('#postscriptInput').value = card.postscript || '';
    $('#postscriptCount').textContent = `${[...(card.postscript || '')].length} / 80`;
    $('#senderInput').value = card.sender;
    $('#layerRange').value = card.layers;
    $('#layerOutput').value = `${card.layers}겹`;
    $('#messageCount').textContent = `${[...card.message].length} / 120`;
    $('#senderIntro').textContent = `${card.sender || '누군가'}가 보낸 카드가 도착했어요.`;
    updateMessagePreview();
    renderMessageSuggestions();
    setMode(card.mode);
    resetGift(false);
    selectPaint(card.paint);
    bindEvents();
    requestAnimationFrame(sizePaintCanvas);
    window.addEventListener('resize', sizePaintCanvas, { passive: true });
    if ('ResizeObserver' in window) new ResizeObserver(sizePaintCanvas).observe($('#paintBoard'));
  }

  function bindEvents() {
    $$('[data-mode]').forEach((tab) => tab.addEventListener('click', () => {
      setMode(tab.dataset.mode);
      playTone('tap');
      if (card.mode !== tab.dataset.mode) {
        card.mode = tab.dataset.mode;
        resetGift(false);
        resetPaint();
      }
    }));
    $('#openBox').addEventListener('click', openGift);
    $('#giftVisual').addEventListener('click', openGift);
    $('#heroPlay').addEventListener('click', () => {
      if (card.mode !== 'gift') {
        card.mode = 'gift';
        setMode('gift');
      }
      $('#playArea').scrollIntoView({ behavior: 'smooth', block: 'start' });
      window.setTimeout(() => $('#openBox').focus({ preventScroll: true }), 400);
    });
    $$('[data-replay]').forEach((button) => button.addEventListener('click', () => {
      if (button.dataset.replay === 'gift') resetGift(true);
      else resetPaint();
      playTone('tap');
    }));
    $$('[data-open-create]').forEach((button) => button.addEventListener('click', openCreateDialog));
    $$('[data-close-dialog]').forEach((button) => button.addEventListener('click', () => dialog.close()));
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    $('#soundToggle').addEventListener('click', toggleSound);
    $('#layerRange').addEventListener('input', (event) => { $('#layerOutput').value = `${event.target.value}겹`; });
    $('#messageInput').addEventListener('input', (event) => {
      const length = [...event.target.value].length;
      $('#messageCount').textContent = `${length} / 120`;
      updateMessagePreview();
      clearError();
    });
    $('#senderInput').addEventListener('input', () => { clearError(); updateMessagePreview(); });
    $('#postscriptInput').addEventListener('input', (event) => {
      $('#postscriptCount').textContent = `${[...event.target.value].length} / 80`;
    });
    $$('input[name="mode"]').forEach((radio) => radio.addEventListener('change', () => {
      $('#layerSetting').hidden = radio.value !== 'gift';
      $('#paintSetting').hidden = radio.value !== 'tomato';
    }));
    $$('.phrase-category').forEach((button) => button.addEventListener('click', () => {
      phraseCategory = button.dataset.messageCategory;
      $$('.phrase-category').forEach((category) => {
        const active = category === button;
        category.classList.toggle('is-active', active);
        category.setAttribute('aria-pressed', String(active));
      });
      renderMessageSuggestions();
    }));
    $('#shuffleMessage').addEventListener('click', () => {
      const current = $('#messageInput').value;
      const options = phraseLibrary[phraseCategory].filter((message) => message !== current);
      useSuggestedMessage(options[Math.floor(Math.random() * options.length)] || phraseLibrary[phraseCategory][0]);
    });
    $('#createForm').addEventListener('submit', createCard);
    $('#copyLink').addEventListener('click', copyLink);
    $$('.color-choice').forEach((button) => button.addEventListener('click', () => {
      selectPaint(button.dataset.paint);
      playTone('tap');
    }));
    $('#paintBoard').addEventListener('pointerdown', throwPaint);
    $('#paintBoard').addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        const rect = $('#paintBoard').getBoundingClientRect();
        addSplash(rect.width * (0.32 + Math.random() * 0.36) / rect.width, rect.height * (0.3 + Math.random() * 0.4) / rect.height, true);
      }
    });
    $('#showMessage').addEventListener('click', () => showResult('paintResult'));
    $$('[data-reveal-postscript]').forEach((button) => button.addEventListener('click', () => {
      const message = button.nextElementSibling;
      message.hidden = false;
      button.hidden = true;
      playTone('pop');
    }));
    $('#undoPaint').addEventListener('click', undoPaint);
    $('#clearPaint').addEventListener('click', () => {
      resetPaint();
      playTone('tap');
      $('#paintBoard').focus({ preventScroll: true });
    });
    window.addEventListener('hashchange', () => {
      card = readCard();
      remaining = card.layers;
      $('#senderIntro').textContent = `${card.sender || '누군가'}가 보낸 카드가 도착했어요.`;
      resetGift(false);
      resetPaint();
      selectPaint(card.paint);
      setMode(card.mode);
    });
  }

  function setMode(mode) {
    const isGift = mode !== 'tomato';
    document.body.classList.toggle('is-shared-card', hasSharedCard);
    document.body.dataset.sharedMode = isGift ? 'gift' : 'tomato';
    $('#giftPanel').hidden = !isGift;
    $('#tomatoPanel').hidden = isGift;
    $('#giftTab').classList.toggle('is-active', isGift);
    $('#tomatoTab').classList.toggle('is-active', !isGift);
    $('#giftTab').setAttribute('aria-selected', String(isGift));
    $('#tomatoTab').setAttribute('aria-selected', String(!isGift));
    $('#layerSetting').hidden = $('#createForm input[name="mode"]:checked').value !== 'gift';
    $('#paintSetting').hidden = $('#createForm input[name="mode"]:checked').value !== 'tomato';
    if (!isGift) requestAnimationFrame(sizePaintCanvas);
  }

  function resetGift(announce) {
    remaining = card.layers;
    $('#giftVisual').hidden = false;
    $('#giftVisual').classList.remove('is-hidden', 'is-opening');
    $('#giftVisual').style.setProperty('--gift-scale', '1');
    $('#giftResult').hidden = true;
    $('#giftPrompt').innerHTML = '수상한 선물을<br>열어 보세요';
    $('#giftQuip').textContent = announce ? '좋아요, 이번엔 천천히 열어 봐요.' : quotes[0];
    $('#giftStage').style.setProperty('--gift-main', 'var(--gift-coral)');
    $('#giftStage').style.setProperty('--gift-ribbon', 'var(--gift-ribbon-yellow)');
  }

  function openGift() {
    if (remaining < 1) return;
    const visual = $('#giftVisual');
    visual.classList.remove('is-opening');
    void visual.offsetWidth;
    visual.classList.add('is-opening');
    playTone('pop');
    burst($('#giftStage'), 25);
    remaining -= 1;
    const opened = card.layers - remaining;
    const scale = Math.max(.48, 1 - opened * .072);
    visual.style.setProperty('--gift-scale', String(scale));
    const palette = [
      ['--gift-coral', '--gift-ribbon-yellow'], ['--gift-blue', '--gift-ribbon-gold'], ['--gift-green', '--gift-ribbon-coral'],
      ['--gift-pink', '--gift-ribbon-blue'], ['--gift-gold', '--gift-ribbon-green'], ['--gift-purple', '--gift-ribbon-yellow']
    ];
    const colors = palette[opened % palette.length];
    $('#giftStage').style.setProperty('--gift-main', `var(${colors[0]})`);
    $('#giftStage').style.setProperty('--gift-ribbon', `var(${colors[1]})`);
    $('#giftQuip').textContent = remaining ? quotes[Math.min(opened, quotes.length - 1)] : '이제야 다 열었네요. 기다렸어요!';
    if (remaining === 0) {
      visual.classList.add('is-hidden');
      window.setTimeout(() => {
        visual.hidden = true;
        fillResult($('#giftResult'));
        $('#giftResult').hidden = false;
        playTone('fanfare');
        burst($('#giftStage'), 70);
      }, 390);
    }
  }

  function setProgress(bar, label, percent) {
    bar.style.transform = `scaleX(${percent / 100})`;
    label.textContent = `${percent}%`;
    bar.parentElement.setAttribute('aria-valuenow', String(percent));
  }

  function fillResult(result) {
    $('.secret-message', result).textContent = card.message || '메시지를 준비하지 못했어요.';
    $('.result-sender', result).textContent = card.sender ? `— ${card.sender}` : '';
    const postscriptButton = $('[data-reveal-postscript]', result);
    const postscriptMessage = $('.postscript-message', result);
    postscriptMessage.textContent = card.postscript;
    postscriptButton.hidden = !card.postscript;
    postscriptMessage.hidden = true;
  }

  function showResult(id) {
    fillResult($(`#${id}`));
    $(`#${id}`).hidden = false;
    if (id === 'paintResult') {
      $('#paintSecret').setAttribute('aria-hidden', 'true');
      $('#paintTools').hidden = true;
    }
    $('#boardInstruction').hidden = true;
    playTone('fanfare');
    burst($('.paint-stage'), 60);
  }

  function selectPaint(color) {
    currentPaint = color;
    $$('.color-choice').forEach((button) => {
      const active = button.dataset.paint === color;
      button.classList.toggle('is-selected', active);
      button.setAttribute('aria-pressed', String(active));
    });
  }

  function throwPaint(event) {
    if (event.button !== 0 || $('#paintResult').hidden === false) return;
    const rect = $('#paintBoard').getBoundingClientRect();
    addSplash((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height, false, event.clientX, event.clientY);
  }

  function addSplash(x, y, keyboard, clientX, clientY) {
    if ($('#paintResult').hidden === false) return;
    splashes.push({ x: Math.max(.04, Math.min(.96, x)), y: Math.max(.06, Math.min(.94, y)), color: currentPaint, seed: Math.random() * 10, size: .18 + Math.random() * .055 });
    drawPaint();
    updatePaintProgress();
    syncPaintControls();
    if (!keyboard && Number.isFinite(clientX)) flyTomato(clientX, clientY);
    playTone('splat');
    if (hitPercent >= 55) $('#revealHelp').textContent = '준비됐어요. 메시지를 확인해 보세요.';
  }

  function sizePaintCanvas() {
    const rect = $('#paintBoard').getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nextDpr = Math.min(window.devicePixelRatio || 1, 2);
    if (Math.round(rect.width * nextDpr) === paintCanvas.width && Math.round(rect.height * nextDpr) === paintCanvas.height) return;
    canvasWidth = rect.width;
    canvasHeight = rect.height;
    dpr = nextDpr;
    [paintCanvas, maskCanvas, textCanvas].forEach((canvas) => {
      canvas.width = Math.round(canvasWidth * dpr);
      canvas.height = Math.round(canvasHeight * dpr);
    });
    drawPaint();
  }

  function drawBlob(ctx, x, y, radius, seed, color, addDrops) {
    ctx.save();
    ctx.translate(x, y);
    ctx.beginPath();
    const points = 24;
    for (let i = 0; i <= points; i += 1) {
      const angle = i / points * Math.PI * 2;
      const wobble = 0.84 + (Math.sin(angle * 3 + seed) * .075) + (Math.cos(angle * 5 - seed) * .06) + (Math.sin(angle * 9 + seed * 2) * .035);
      const px = Math.cos(angle) * radius * wobble;
      const py = Math.sin(angle) * radius * wobble * .82;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    if (addDrops) {
      for (let i = 0; i < 4; i += 1) {
        const angle = seed + i * 1.73;
        const distance = radius * (1.13 + (i % 2) * .12);
        ctx.beginPath();
        ctx.ellipse(Math.cos(angle) * distance, Math.sin(angle) * distance * .78, radius * (.12 + (i % 2) * .035), radius * .09, angle, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  function drawPaint() {
    if (!canvasWidth || !canvasHeight) return;
    [paintCtx, maskCtx, textCtx].forEach((ctx) => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height); });
    paintCtx.save(); maskCtx.save();
    paintCtx.scale(dpr, dpr); maskCtx.scale(dpr, dpr);
    splashes.forEach((splash) => {
      const x = splash.x * canvasWidth;
      const y = splash.y * canvasHeight;
      const radius = splash.size * Math.min(canvasWidth, canvasHeight);
      drawBlob(paintCtx, x, y, radius, splash.seed, cssColor(splash.color), true);
      drawBlob(maskCtx, x, y, radius, splash.seed, getComputedStyle(document.documentElement).getPropertyValue('--color-fringe').trim(), true);
    });
    paintCtx.restore(); maskCtx.restore();

    const message = card.message || '깜짝 메시지';
    textCtx.save();
    textCtx.scale(dpr, dpr);
    const fontSize = Math.max(16, Math.min(31, canvasWidth * .055));
    textCtx.font = `600 ${fontSize}px ${getComputedStyle(document.documentElement).getPropertyValue('--font-display')}`;
    textCtx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--color-ink').trim();
    textCtx.textAlign = 'center';
    textCtx.textBaseline = 'middle';
    const lines = wrapText(textCtx, message, canvasWidth * .7);
    const lineHeight = fontSize * 1.35;
    const startY = canvasHeight * .52 - (lines.length - 1) * lineHeight / 2;
    lines.forEach((line, index) => textCtx.fillText(line, canvasWidth / 2, startY + index * lineHeight));
    textCtx.restore();
    paintCtx.globalCompositeOperation = 'source-atop';
    paintCtx.drawImage(textCanvas, 0, 0);
    paintCtx.globalCompositeOperation = 'source-over';
  }

  function wrapText(ctx, text, maxWidth) {
    const chars = [...text];
    const lines = [];
    let line = '';
    chars.forEach((char) => {
      const next = line + char;
      if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = char; }
      else line = next;
    });
    if (line) lines.push(line);
    return lines;
  }

  function cssColor(key) {
    return getComputedStyle(document.documentElement).getPropertyValue(paintColors[key] || paintColors.red).trim();
  }

  function updatePaintProgress() {
    if (!maskCanvas.width || !maskCanvas.height) return;
    const data = maskCtx.getImageData(0, 0, maskCanvas.width, maskCanvas.height).data;
    const columns = 18;
    const rows = 12;
    let visible = 0;
    let sampleCount = 0;
    for (let row = 1; row < rows - 1; row += 1) {
      for (let column = 1; column < columns - 1; column += 1) {
        const px = Math.floor((column + .5) / columns * maskCanvas.width);
        const py = Math.floor((row + .5) / rows * maskCanvas.height);
        const offset = (py * maskCanvas.width + px) * 4 + 3;
        if (data[offset] > 64) visible += 1;
        sampleCount += 1;
      }
    }
    hitPercent = Math.min(100, Math.round(visible / sampleCount * 100));
    setProgress($('#paintProgress'), $('#paintProgressText'), hitPercent);
    $('#showMessage').disabled = hitPercent < 55;
  }

  function syncPaintControls() {
    const canEdit = splashes.length > 0 && $('#paintResult').hidden;
    $('#undoPaint').disabled = !canEdit;
    $('#clearPaint').disabled = !canEdit;
  }

  function undoPaint() {
    if (!splashes.length || !$('#paintResult').hidden) return;
    splashes.pop();
    drawPaint();
    updatePaintProgress();
    syncPaintControls();
    playTone('tap');
  }

  function resetPaint() {
    splashes = [];
    hitPercent = 0;
    $('#paintResult').hidden = true;
    $('#paintTools').hidden = false;
    $('#boardInstruction').hidden = false;
    $('#showMessage').disabled = true;
    $('#revealHelp').textContent = '절반 넘게 칠하면 메시지를 볼 수 있어요.';
    $('#paintSecret').textContent = card.message;
    setProgress($('#paintProgress'), $('#paintProgressText'), 0);
    syncPaintControls();
    requestAnimationFrame(() => { sizePaintCanvas(); drawPaint(); });
  }

  function flyTomato(x, y) {
    const tomato = $('#tomatoToss');
    tomato.style.left = `${x - 20}px`;
    tomato.style.top = `${y - 22}px`;
    tomato.classList.remove('is-flying');
    void tomato.offsetWidth;
    tomato.classList.add('is-flying');
  }

  function openCreateDialog() {
    $('#shareResult').hidden = true;
    $('#copyStatus').textContent = '';
    clearError();
    $('#messageInput').value = card.message;
    $('#postscriptInput').value = card.postscript || '';
    $('#postscriptCount').textContent = `${[...(card.postscript || '')].length} / 80`;
    $('#senderInput').value = card.sender;
    $('#messageCount').textContent = `${[...card.message].length} / 120`;
    updateMessagePreview();
    $('#layerRange').value = card.layers;
    $('#layerOutput').value = `${card.layers}겹`;
    $$('input[name="mode"]').forEach((radio) => { radio.checked = radio.value === card.mode; });
    setMode(card.mode);
    dialog.showModal();
  }

  function createCard(event) {
    event.preventDefault();
    const message = $('#messageInput').value.trim();
    if (!message) { setError('비밀 메시지를 적어 주세요.', $('#messageInput')); return; }
    if ([...message].length > 120) { setError('메시지는 120자 안으로 적어 주세요.', $('#messageInput')); return; }
    const mode = $('input[name="mode"]:checked').value;
    const sender = [...$('#senderInput').value.trim()].slice(0, 24).join('');
    const postscript = [...$('#postscriptInput').value.trim()].slice(0, 80).join('');
    card = { mode, layers: Math.max(5, Math.min(30, Number($('#layerRange').value) || 5)), message, postscript, sender, paint: currentPaint };
    remaining = card.layers;
    const encoded = encodeCard(card);
    history.replaceState(null, '', `${location.pathname}${location.search}#${encoded}`);
    $('#shareUrl').value = location.href;
    $('#previewCard').href = location.href;
    $('#shareResult').hidden = false;
    $('#senderIntro').textContent = `${card.sender || '누군가'}가 보낸 카드가 도착했어요.`;
    updateMessagePreview();
    resetGift(false);
    resetPaint();
    setMode(card.mode);
    playTone('tap');
    $('#copyStatus').textContent = '새 카드 설정이 이 화면에도 적용됐어요.';
  }

  function renderMessageSuggestions() {
    const container = $('#messageSuggestions');
    if (!container) return;
    container.replaceChildren();
    phraseLibrary[phraseCategory].forEach((message) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'phrase-suggestion';
      button.textContent = message;
      button.addEventListener('click', () => useSuggestedMessage(message));
      container.append(button);
    });
  }

  function useSuggestedMessage(message) {
    $('#messageInput').value = [...message].slice(0, 120).join('');
    $('#messageCount').textContent = `${[...$('#messageInput').value].length} / 120`;
    updateMessagePreview();
    clearError();
  }

  function updateMessagePreview() {
    if (!$('#messagePreviewText')) return;
    $('#messagePreviewText').textContent = $('#messageInput').value.trim() || '메시지가 여기에 보여요.';
    $('#senderPreview').textContent = $('#senderInput').value.trim() ? `— ${$('#senderInput').value.trim()}` : '보내는 사람';
  }

  function setError(message, field) {
    const error = $('#formError');
    error.textContent = message;
    error.hidden = false;
    field.setAttribute('aria-invalid', 'true');
    field.focus();
  }

  function clearError() {
    $('#formError').hidden = true;
    $('#formError').textContent = '';
    $$('#messageInput, #senderInput').forEach((field) => field.removeAttribute('aria-invalid'));
  }

  async function copyLink() {
    const input = $('#shareUrl');
    try {
      await navigator.clipboard.writeText(input.value);
      $('#copyStatus').textContent = '링크를 복사했어요. 친구에게 보내 보세요!';
    } catch {
      input.focus(); input.select();
      const copied = document.execCommand('copy');
      $('#copyStatus').textContent = copied ? '링크를 복사했어요. 친구에게 보내 보세요!' : '링크를 선택했어요. 복사해 주세요.';
    }
    playTone('tap');
  }

  function toggleSound() {
    soundEnabled = !soundEnabled;
    $('#soundToggle').setAttribute('aria-pressed', String(soundEnabled));
    $('#soundLabel').textContent = soundEnabled ? '소리 끄기' : '소리 켜기';
    $('.sound-symbol').textContent = soundEnabled ? '♫' : '♪';
    if (soundEnabled) {
      try {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (AudioContextClass) {
          audioContext ||= new AudioContextClass();
          audioContext.resume();
        }
      } catch { soundEnabled = false; }
    }
    playTone('tap');
  }

  function playTone(type) {
    if (!soundEnabled) return;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      audioContext ||= new AudioContextClass();
      if (audioContext.state === 'suspended') audioContext.resume();
      const now = audioContext.currentTime;
      const notes = type === 'fanfare' ? [523, 659, 784] : type === 'splat' ? [220, 145] : type === 'pop' ? [380, 580] : [620];
      notes.forEach((frequency, index) => {
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        oscillator.type = type === 'splat' ? 'triangle' : 'sine';
        oscillator.frequency.setValueAtTime(frequency, now + index * .07);
        oscillator.frequency.exponentialRampToValueAtTime(Math.max(75, frequency * .7), now + index * .07 + .15);
        gain.gain.setValueAtTime(.0001, now + index * .07);
        gain.gain.exponentialRampToValueAtTime(type === 'fanfare' ? .08 : .045, now + index * .07 + .015);
        gain.gain.exponentialRampToValueAtTime(.0001, now + index * .07 + .18);
        oscillator.connect(gain).connect(audioContext.destination);
        oscillator.start(now + index * .07);
        oscillator.stop(now + index * .07 + .2);
      });
    } catch { /* Audio is an optional enhancement. */ }
  }

  function burst(container, amount) {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let canvas = $('.confetti-canvas', container);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'confetti-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:8;';
      container.append(canvas);
    }
    const bounds = container.getBoundingClientRect();
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(bounds.width * scale));
    canvas.height = Math.max(1, Math.round(bounds.height * scale));
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    const colors = ['--paint-red', '--paint-yellow', '--paint-blue', '--paint-green', '--paint-pink'].map((token) => getComputedStyle(document.documentElement).getPropertyValue(token).trim());
    const particles = Array.from({ length: amount }, () => ({
      x: bounds.width * (.3 + Math.random() * .4), y: bounds.height * .25,
      vx: (Math.random() - .5) * 7, vy: -3 - Math.random() * 5,
      gravity: .12 + Math.random() * .08, size: 3 + Math.random() * 5,
      rotation: Math.random() * 6, spin: (Math.random() - .5) * .16,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));
    const started = performance.now();
    function frame(now) {
      ctx.clearRect(0, 0, bounds.width, bounds.height);
      particles.forEach((particle) => {
        particle.x += particle.vx; particle.y += particle.vy; particle.vy += particle.gravity; particle.rotation += particle.spin;
        ctx.save(); ctx.translate(particle.x, particle.y); ctx.rotate(particle.rotation); ctx.fillStyle = particle.color;
        ctx.globalAlpha = Math.max(0, 1 - (now - started) / 1150);
        ctx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * .7); ctx.restore();
      });
      if (now - started < 1150) requestAnimationFrame(frame);
      else ctx.clearRect(0, 0, bounds.width, bounds.height);
    }
    requestAnimationFrame(frame);
  }

  init();
})();
