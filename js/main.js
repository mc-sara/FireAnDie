// 主逻辑：状态机 + 选择器 + 音效

const ITEMS = [
  { name: '金纸',   img: 'assets/paper/金箔纸.png', type: 'paper' },
  { name: '银纸',   img: 'assets/paper/银箔纸.png', type: 'paper' },
  { name: '金元宝', img: 'assets/paper/元宝.png',   type: 'solid' },
  { name: '冥钞',   img: 'assets/paper/冥币.png',   type: 'paper' },
  { name: '纸衣',   img: 'assets/paper/纸衣.png',   type: 'paper' }
];

const BURN_DURATION = 3; // 秒
const AUDIO_PATH = 'assets/audio/火焰燃烧.mp3';

// DOM
const homeScreen  = document.getElementById('home-screen');
const burnScreen  = document.getElementById('burn-screen');
const doneScreen  = document.getElementById('done-screen');
const picker      = document.getElementById('picker');
const currentName = document.getElementById('current-name');
const nameInput   = document.getElementById('name-input');
const burnBtn     = document.getElementById('burn-btn');
const canvas      = document.getElementById('burn-canvas');
const doneText    = document.getElementById('done-text');
const againBtn    = document.getElementById('again-btn');

let selectedIdx = 0;
let audio = null;
let stopBurn = null;

// 初始化音效
try {
  audio = new Audio(AUDIO_PATH);
  audio.loop = true;
  audio.preload = 'auto';
} catch (e) {
  audio = null;
}

// 生成选择卡片
ITEMS.forEach(function (item, i) {
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = '<img src="' + item.img + '" alt="' + item.name + '"><span>' + item.name + '</span>';
  card.addEventListener('click', function () {
    const target = card.offsetLeft - picker.clientWidth / 2 + card.offsetWidth / 2;
    picker.scrollTo({ left: target, behavior: 'smooth' });
  });
  picker.appendChild(card);
});

const cards = picker.querySelectorAll('.card');

// 检测居中卡片
function updateCenter() {
  const containerCenter = picker.scrollLeft + picker.clientWidth / 2;
  let minDist = Infinity;
  let centerIdx = 0;
  cards.forEach(function (card, i) {
    const cardCenter = card.offsetLeft + card.offsetWidth / 2;
    const dist = Math.abs(cardCenter - containerCenter);
    if (dist < minDist) {
      minDist = dist;
      centerIdx = i;
    }
  });
  selectedIdx = centerIdx;
  currentName.textContent = ITEMS[centerIdx].name;
  cards.forEach(function (c, i) {
    c.classList.toggle('active', i === centerIdx);
  });
}

picker.addEventListener('scroll', updateCenter, { passive: true });
setTimeout(updateCenter, 50);

// 屏幕切换
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(function (s) {
    s.classList.remove('active');
  });
  document.getElementById(id).classList.add('active');
}

// 点火
burnBtn.addEventListener('click', function () {
  const name = nameInput.value.trim() || '先祖';
  const item = ITEMS[selectedIdx];

  showScreen('burn-screen');

  // 播放音效
  if (audio) {
    audio.currentTime = 0;
    audio.play().catch(function () {});
  }

  // 启动燃烧动画
  stopBurn = startBurn(canvas, item.img, item.type, BURN_DURATION, function () {
    if (audio) audio.pause();
    doneText.textContent = '已送达至 ' + name;
    showScreen('done-screen');
  });
});

// 再烧一张
againBtn.addEventListener('click', function () {
  if (stopBurn) { stopBurn(); stopBurn = null; }
  showScreen('home-screen');
  setTimeout(updateCenter, 50);
});

// 防止输入框聚焦时 iOS 缩放已在 CSS 中通过 font-size:16px 处理
