// 테스트/앱 심사용 이메일 계정 2개를 만든다 (인증 메일 없이 바로 로그인 가능)
//
//   node --env-file=<관리자 키가 있는 env 파일> scripts/create-test-accounts.mjs [이름] [--couple]
//
// 이름: 이메일 앞부분 (기본 test → test1@example.com, test2@example.com). 이미 있으면 다른 이름으로
//
// 필요한 환경 변수: SUPABASE_URL(또는 NEXT_PUBLIC_SUPABASE_URL), SUPABASE_SERVICE_ROLE_KEY(또는 SUPABASE_SECRET_KEY)
// --couple: 두 계정을 커플로 연결까지 한다
// 비밀번호는 매번 무작위로 만들어 화면에만 출력한다 (저장소가 public이므로 파일에 적지 말 것)
import { randomBytes } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY
if (!url || !key) {
  console.error('SUPABASE_URL과 SUPABASE_SERVICE_ROLE_KEY가 필요해요.')
  process.exit(1)
}

const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
const prefix = process.argv.slice(2).find(a => !a.startsWith('--')) ?? 'test'
const ids = []
const accounts = []

for (const n of [1, 2]) {
  const email = `${prefix}${n}@example.com`
  const password = randomBytes(9).toString('base64url')
  const { data, error } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: `테스트${n}` },
  })
  if (error) {
    console.error(`${email} 생성 실패:`, error.message)
    if (accounts.length) console.table(accounts)
    process.exit(1)
  }
  ids.push(data.user.id)
  accounts.push({ email, password })
}
console.table(accounts)

if (process.argv.includes('--couple')) {
  const { error } = await admin.from('couples').insert({ user1_id: ids[0], user2_id: ids[1], status: 'active' })
  if (error) {
    console.error('커플 연결 실패 (계정은 만들어졌어요):', error.message)
    process.exit(1)
  }
  console.log('두 계정을 커플로 연결했어요.')
}
