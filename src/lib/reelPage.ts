// 릴스 보기: 인스타그램 페이지를 연 WebView 안에서 돌아가는 스크립트.
// 페이지에서 영상을 찾으면 영상만 화면에 꽉 채우고, 못 찾으면(사진 게시물, 로그인 요구 등)
// 페이지를 원래 모습 그대로 둔다. 좌우로 넘기는 게시물도 한 장만 남기면 넘길 수 없으니 그대로 둔다. 인스타그램이 화면 구조를 바꿔도 최소한 원래 페이지는 보인다.

export type ReelPageMessage =
  | { type: 'ready' }                                    // 스크립트 준비 끝 → 앱이 재생 상태를 알려준다
  | { type: 'video'; muted: boolean; paused: boolean }   // 영상을 찾았거나 재생 상태가 바뀜
  | { type: 'page' }                                     // 영상을 못 찾았거나 좌우로 넘기는 게시물
  | { type: 'blocked' }                                  // 유튜브: 앱 안에서 재생할 수 없는 영상
  | { type: 'failed' }                                   // 유튜브: 불러오지 못함

const FIND_TIMEOUT_MS = 8000
const POST_FIND_TIMEOUT_MS = 3500 // /p/ 게시물은 사진일 때가 많아 덜 기다린다

export const REEL_PAGE_JS = `
(function () {
  if (window.__reel) return;
  var want = { active: false, sound: false };
  var video = null, videoBox = null, userPaused = false, last = '', startedAt = Date.now(), asPage = false;
  var isReel = /\\/reels?\\//.test(location.pathname); // 릴스는 항상 영상 하나

  function send(m) {
    var s = JSON.stringify(m);
    if (s === last) return;
    last = s;
    window.ReactNativeWebView.postMessage(s);
  }

  var style = document.createElement('style');
  style.textContent =
    'html.reel-only,html.reel-only body{background:#000!important;overflow:hidden!important}' +
    'html.reel-only body *{visibility:hidden!important}' +
    'html.reel-only [data-reel-parent]{transform:none!important;filter:none!important;perspective:none!important;' +
    'contain:none!important;will-change:auto!important;clip-path:none!important;opacity:1!important}' +
    'html.reel-only video[data-reel]{visibility:visible!important;position:fixed!important;top:0!important;left:0!important;' +
    'width:100vw!important;height:100vh!important;max-width:none!important;max-height:none!important;margin:0!important;' +
    'transform:none!important;opacity:1!important;object-fit:contain!important;z-index:2147483647!important}' +
    'html.reel-only video[data-reel="fill"]{object-fit:cover!important}';
  document.head.appendChild(style);

  // 아래쪽 추천 영상 말고, 페이지에서 가장 위에 있는 영상을 고른다
  function find() {
    var best = null, top = Infinity;
    document.querySelectorAll('video').forEach(function (v) {
      var r = v.getBoundingClientRect();
      if (r.width < 80 || r.height < 80) return;
      if (r.top < top) { best = v; top = r.top; }
    });
    return best;
  }

  // 영상과 높이가 비슷한 칸 중 가장 바깥 칸. 페이지 다른 곳의 버튼을 게시물의 것으로 착각하지 않게 이 안만 본다
  function boxOf(v) {
    var h = v.getBoundingClientRect().height, box = v;
    for (var p = v.parentElement; p && p !== document.body && p.getBoundingClientRect().height <= h * 1.3; p = p.parentElement) box = p;
    return box;
  }

  // 좌우로 넘기는 게시물인지: 영상 칸 안에 다음 버튼이 있거나, 내용이 칸보다 훨씬 넓다
  var NEXT = '[aria-label="Next"],[aria-label="다음"]';
  function carousel(v) {
    if (isReel) return false;
    if (!v) return !!document.querySelector(NEXT);
    var box = v === video ? videoBox : boxOf(v);
    if (box.querySelector(NEXT)) return true;
    for (var p = v; p !== box && p.parentElement;) {
      p = p.parentElement;
      if (p.clientWidth > 80 && p.scrollWidth > p.clientWidth * 1.4) return true;
    }
    return false;
  }

  function showPage() {
    video = null;
    asPage = true;
    document.documentElement.classList.remove('reel-only');
    send({ type: 'page' });
  }

  function take(v) {
    videoBox = boxOf(v); // 꽉 채우기 전 크기로 정해둔다
    video = v;
    document.querySelectorAll('[data-reel],[data-reel-parent]').forEach(function (el) {
      el.removeAttribute('data-reel'); el.removeAttribute('data-reel-parent');
    });
    v.setAttribute('data-reel', '');
    v.setAttribute('playsinline', '');
    v.loop = true;
    for (var p = v.parentElement; p && p !== document.body; p = p.parentElement) p.setAttribute('data-reel-parent', '');
    document.documentElement.classList.add('reel-only');
    ['play', 'pause', 'volumechange'].forEach(function (n) { v.addEventListener(n, report); });
  }

  // 세로로 긴 영상은 화면을 꽉 채운다(양옆이 조금 잘림). 정사각형·가로 영상은 많이 잘리므로 전체를 보여준다
  function fit() {
    if (!video.videoWidth) return;
    var fill = video.videoHeight / video.videoWidth > 1.6 ? 'fill' : '';
    if (video.getAttribute('data-reel') !== fill) video.setAttribute('data-reel', fill);
  }

  function report() {
    if (!video) return;
    send({ type: 'video', muted: video.muted, paused: video.paused && userPaused });
  }

  // 지금 보고 있는 릴스만 재생한다 (넘긴 영상의 소리가 계속 나지 않도록)
  function apply() {
    if (!video) return;
    var muted = !want.sound;
    if (video.muted !== muted) { video.muted = muted; if (!muted) video.volume = 1; }
    var play = want.active && !userPaused;
    if (play && video.paused) {
      var p = video.play();
      // 소리를 켠 채 재생하는 것이 막히면 소리 없이라도 재생한다
      if (p && p.catch) p.catch(function (e) {
        if (e && e.name === 'NotAllowedError' && !video.muted) { want.sound = false; video.muted = true; video.play().catch(function () {}); }
      });
    }
    if (!play && !video.paused) video.pause();
  }

  function tick() {
    if (video && !video.isConnected) video = null;
    var v = video || find();
    if (carousel(v)) { if (video || !asPage) showPage(); }
    else if (!video) {
      if (v) { take(v); asPage = false; }
      else if (!asPage && Date.now() - startedAt > (isReel ? ${FIND_TIMEOUT_MS} : ${POST_FIND_TIMEOUT_MS})) showPage();
    }
    if (video) { fit(); apply(); report(); }
    // 페이지 그대로일 때도 다른 영상으로 넘어가면 멈춘다
    else if (!want.active) document.querySelectorAll('video').forEach(function (el) { if (!el.paused) el.pause(); });
  }

  // 영상을 누르면: 소리가 꺼져 있으면 켜고, 켜져 있으면 멈추거나 다시 재생
  window.addEventListener('click', function (e) {
    if (!video) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (userPaused) userPaused = false;
    else if (video.muted) want.sound = true;
    else userPaused = true;
    apply(); report();
  }, true);

  window.__reel = {
    set: function (active, sound) {
      if (active && !want.active) userPaused = false;
      want.active = active; want.sound = sound;
      apply(); report();
    }
  };
  send({ type: 'ready' });
  tick();
  setInterval(tick, 300);
})();
true;
`

export const setReelJs = (active: boolean, sound: boolean) =>
  `window.__reel && window.__reel.set(${active}, ${sound}); true;`

export function parseReelMessage(data: string): ReelPageMessage | null {
  try {
    const m = JSON.parse(data)
    return m && ['ready', 'video', 'page', 'blocked', 'failed'].includes(m.type) ? m : null
  } catch {
    return null
  }
}
