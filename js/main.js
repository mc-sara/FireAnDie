// 主逻辑：初始页（固定收件人 + 计数）+ 首页（自选收件人）+ 燃烧 + 结束

const ITEMS = [
  { name: '金纸',   img: 'assets/paper/金箔纸.png', type: 'paper' },
  { name: '银纸',   img: 'assets/paper/银箔纸.png', type: 'paper' },
  { name: '金元宝', img: 'assets/paper/元宝.png',   type: 'solid' },
  { name: '冥钞',   img: 'assets/paper/冥币.png',   type: 'paper' },
  { name: '纸衣',   img: 'assets/paper/纸衣.png',   type: 'paper' }
];

const BURN_DURATION = 3; // 秒
const AUDIO_PATH = 'assets/audio/火焰燃烧.mp3';
const COUNTER_API = '/.netlify/functions/counter';
const FIXED_NAME = '羊的前任';
const LOCAL_FLAG = 'firstDone';

// ===== DOM =====
const introScreen    = document.getElementById('intro-screen');
const homeScreen     = document.getElementById('home-screen');
const burnScreen     = document.getElementById('burn-screen');
const doneScreen     = document.getElementById('done-screen');

const introPicker    = document.getElementById('intro-picker');
const introCurName   = document.getElementById('intro-current-name');
const introCounts    = document.getElementById('intro-counts');
const introBurnBtn   = document.getElementById('intro-burn-btn');

const picker         = document.getElementById('picker');
const currentName    = document.getElementById('current-name');
const nameInput      = document.getElementById('name-input');
const burnBtn        = document.getElementById('burn-btn');

const canvas         = document.getElementById('burn-canvas');
const doneText       = document.getElementById('done-text');
const againBtn       = document.getElementById('again-btn');

let selectedIdx = 0;       // 首页选中
let introIdx    = 0;       // 初始页选中
let audio = null;
let stopBurn = null;
let burnCtx = 'home';      // 当前燃烧来源：'intro' | 'home'

// ===== 音效 =====
try {
  audio = new Audio(AUDIO_PATH);
  audio.loop = true;
  audio.preload = 'auto';
} catch (e) {
  audio = null;
}

// ===== 生成选择卡片（两个 picker 共用） =====
function buildPicker(container) {
  ITEMS.forEach(function (item) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = '<img src="' + item.img + '" alt="' + item.name + '"><span>' + item.name + '</span>';
    card.addEventListener('click', function () {
      const target = card.offsetLeft - container.clientWidth / 2 + card.offsetWidth / 2;
      container.scrollTo({ left: target, behavior: 'smooth' });
    });
    container.appendChild(card);
  });
}
buildPicker(introPicker);
buildPicker(picker);

const introCards = introPicker.querySelectorAll('.card');
const cards      = picker.querySelectorAll('.card');

// ===== 居中检测 =====
function makeUpdateCenter(container, cardEls, onCenter) {
  return function () {
    const containerCenter = container.scrollLeft + container.clientWidth / 2;
    let minDist = Infinity;
    let centerIdx = 0;
    cardEls.forEach(function (card, i) {
      const cardCenter = card.offsetLeft + card.offsetWidth / 2;
      const dist = Math.abs(cardCenter - containerCenter);
      if (dist < minDist) { minDist = dist; centerIdx = i; }
    });
    onCenter(centerIdx);
  };
}

const updateIntroCenter = makeUpdateCenter(introPicker, introCards, function (idx) {
  introIdx = idx;
  introCurName.textContent = ITEMS[idx].name;
  introCards.forEach(function (c, i) { c.classList.toggle('active', i === idx); });
});

const updateCenter = makeUpdateCenter(picker, cards, function (idx) {
  selectedIdx = idx;
  currentName.textContent = ITEMS[idx].name;
  cards.forEach(function (c, i) { c.classList.toggle('active', i === idx); });
});

introPicker.addEventListener('scroll', updateIntroCenter, { passive: true });
picker.addEventListener('scroll', updateCenter, { passive: true });

// ===== 屏幕切换 =====
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(function (s) {
    s.classList.remove('active');
  });
  document.getElementById(id).classList.add('active');
}

// ===== 计数 API =====
async function fetchCounts() {
  try {
    const res = await fetch(COUNTER_API);
    const data = await res.json();
    return (data && data.counts) || {};
  } catch (e) {
    return null;
  }
}

async function addCount(item) {
  try {
    const res = await fetch(COUNTER_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: item })
    });
    const data = await res.json();
    return data || null;
  } catch (e) {
    return null;
  }
}

function renderCounts(counts) {
  if (!counts) {
    introCounts.textContent = '计数加载失败';
    return;
  }
  const parts = ITEMS.map(function (it) {
    return it.name + ' ×' + (counts[it.name] || 0);
  });
  introCounts.innerHTML = '羊的前任已经收到：<br>' + parts.join('　');
}

// 初始页进入时拉取一次计数
fetchCounts().then(renderCounts);

// ===== 燃烧流程 =====
function startBurnFlow(item, onDone) {
  showScreen('burn-screen');
  if (audio) {
    audio.currentTime = 0;
    audio.play().catch(function () {});
  }
  stopBurn = startBurn(canvas, item.img, item.type, BURN_DURATION, function () {
    if (audio) audio.pause();
    onDone();
  });
}

// 初始页点火
introBurnBtn.addEventListener('click', function () {
  burnCtx = 'intro';
  startBurnFlow(ITEMS[introIdx], function () {
    // 累加计数
    addCount(ITEMS[introIdx].name).then(function (data) {
      const n = (data && data.count) || null;
      const itemName = ITEMS[introIdx].name;
      if (n !== null) {
        doneText.textContent = '羊的前任已经收到 ' + n + ' 张 ' + itemName;
      } else {
        doneText.textContent = '已为羊的前任烧 ' + itemName;
      }
      // 写入本地标记（仅当前会话）
      try { sessionStorage.setItem(LOCAL_FLAG, '1'); } catch (e) {}
      againBtn.textContent = '进入';
      showScreen('done-screen');
    });
  });
});

// 首页点火
burnBtn.addEventListener('click', function () {
  burnCtx = 'home';
  const name = nameInput.value.trim() || '先祖';
  startBurnFlow(ITEMS[selectedIdx], function () {
    doneText.textContent = '已送达至 ' + name;
    againBtn.textContent = '再烧一张';
    showScreen('done-screen');
  });
});

// 再烧一张 / 进入：根据来源回到对应页面
againBtn.addEventListener('click', function () {
  if (stopBurn) { stopBurn(); stopBurn = null; }
  showScreen('home-screen');
  setTimeout(updateCenter, 50);
});

// ===== 启动：判断是否已完成初始烧纸 =====
setTimeout(function () {
  updateIntroCenter();
  updateCenter();
  let done = false;
  try { done = sessionStorage.getItem(LOCAL_FLAG) === '1'; } catch (e) {}
  if (done) {
    // 已完成初始烧纸，直接进主页
    showScreen('home-screen');
  } else {
    // 显示初始页（默认 active 已在 HTML）
    showScreen('intro-screen');
  }
}, 50);
