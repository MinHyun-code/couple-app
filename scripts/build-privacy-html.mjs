import { PRIVACY_INTRO, PRIVACY_SECTIONS, PRIVACY_CONTACT_EMAIL } from '../src/lib/privacyPolicy.ts'
import { writeFileSync } from 'node:fs'
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const body = PRIVACY_SECTIONS.map(s => `  <h2>${esc(s.title)}</h2>\n` + s.body.map(l => `  <p>${esc(l)}</p>`).join('\n')).join('\n')
const html = `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>우리의 날 개인정보처리방침</title>
<!-- 이 파일은 scripts/build-privacy-html.mjs가 src/lib/privacyPolicy.ts로 만든다. 직접 고치지 말 것 -->
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif; max-width: 720px; margin: 0 auto; padding: 32px 20px 64px; color: #333; line-height: 1.7; }
  h1 { font-size: 24px; color: #FF6B9D; }
  h2 { font-size: 17px; margin-top: 32px; }
  p { margin: 6px 0; color: #555; }
  a { color: #FF6B9D; }
</style>
</head>
<body>
  <h1>우리의 날 개인정보처리방침</h1>
  <p>${esc(PRIVACY_INTRO)}</p>
${body}
  <p><a href="mailto:${PRIVACY_CONTACT_EMAIL}">문의 메일 보내기</a></p>
</body>
</html>
`
writeFileSync(new URL('../docs/privacy-policy.html', import.meta.url), html)
console.log('docs/privacy-policy.html 생성 완료')