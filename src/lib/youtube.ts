// 유튜브 링크 구분과, 앱 안에서 재생하는 페이지 (유튜브 공식 IFrame Player)

export type YoutubeVideo = { id: string; shorts: boolean }

// 유튜브 링크면 영상 번호를 꺼낸다. 아니면 null
export function parseYoutube(url: string): YoutubeVideo | null {
  const m = url.trim().match(/^https?:\/\/(?:www\.|m\.|music\.)?(youtube\.com|youtube-nocookie\.com|youtu\.be)\/([^#]*)/i)
  if (!m) return null
  const rest = m[2]
  const id = m[1].toLowerCase() === 'youtu.be'
    ? rest.match(/^([\w-]{11})(?![\w-])/)?.[1]
    : rest.match(/^(?:shorts|embed|live|v)\/([\w-]{11})(?![\w-])/i)?.[1] ?? rest.match(/^watch\/?\?(?:.*&)?v=([\w-]{11})(?![\w-])/i)?.[1]
  return id ? { id, shorts: /^shorts\//i.test(rest) } : null
}

export const youtubeUrl = ({ id, shorts }: YoutubeVideo) =>
  shorts ? `https://www.youtube.com/shorts/${id}` : `https://www.youtube.com/watch?v=${id}`

// 유튜브는 어느 앱에서 재생하는지 알 수 있어야 영상을 내준다 (없으면 오류 153). 앱 번호를 주소처럼 쓴다
export const YOUTUBE_ORIGIN = 'https://com.together.ourdays'

const LOAD_TIMEOUT_MS = 12000

// 릴스 페이지(reelPage.ts)와 같은 메시지와 window.__reel.set을 써서 화면 쪽은 똑같이 다룬다
export const youtubeHtml = ({ id }: YoutubeVideo) => `<!DOCTYPE html>
<html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}#player,iframe{position:fixed;top:0;left:0;width:100%;height:100%;border:0}</style>
</head><body><div id="player"></div>
<script>
(function () {
  var player, last = '', ready = false, want = { active: false, sound: false }, settleAt = 0, dead = false;

  function send(m) {
    var s = JSON.stringify(m);
    if (dead || s === last) return;
    last = s;
    window.ReactNativeWebView && window.ReactNativeWebView.postMessage(s);
  }
  // 못 보는 영상으로 알린 뒤에는 아무것도 더 보내지 않는다 (안내 화면이 유지되게)
  function fail(type) { send({ type: type }); dead = true; }

  // 재생기 안의 버튼으로 소리를 바꿔도 앱이 알 수 있게 알려준다.
  // 앱이 방금 바꾼 소리는 재생기에 반영되기까지 잠깐 걸리므로 그동안은 앱이 정한 값을 믿는다
  function report() {
    var muted = Date.now() < settleAt ? !want.sound : player.isMuted();
    send({ type: 'video', muted: muted, paused: false });
  }

  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player('player', {
      videoId: '${id}',
      width: '100%', height: '100%',
      playerVars: { playsinline: 1, rel: 0, mute: 1, loop: 1, playlist: '${id}', origin: location.origin },
      events: {
        onReady: function () {
          ready = true;
          window.__reel = {
            set: function (active, sound) {
              if (sound !== want.sound) settleAt = Date.now() + 1500;
              if (sound) player.unMute(); else player.mute();
              if (active && !want.active) player.playVideo();
              if (!active) player.pauseVideo();
              want.active = active; want.sound = sound;
              report();
            }
          };
          settleAt = Date.now() + 1500;
          send({ type: 'ready' });
          report();
          setInterval(report, 500);
        },
        // 올린 사람이 막아둔 영상, 지워졌거나 비공개인 영상
        onError: function () { fail('blocked'); }
      }
    });
  };

  var api = document.createElement('script');
  api.src = 'https://www.youtube.com/iframe_api';
  api.onerror = function () { fail('failed'); };
  document.head.appendChild(api);
  setTimeout(function () { if (!ready) fail('failed'); }, ${LOAD_TIMEOUT_MS});
})();
</script></body></html>`
