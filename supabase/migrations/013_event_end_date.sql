-- ============================================================
-- 013: 여러 날 일정 (시작일 ~ 종료일)
--
-- end_date 가 비어 있으면(NULL) 지금까지처럼 event_date 하루짜리 일정.
-- 기존 일정은 모두 NULL 이라 그대로이고, 이 컬럼을 모르는 이전 버전 앱도
-- 그대로 동작한다 (시작일에만 보임).
--
-- 여러 번 실행해도 안전합니다. Supabase SQL Editor에 붙여넣고 실행하세요.
-- ============================================================

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS end_date DATE;

-- 이전 달에 시작해서 이번 달까지 이어지는 일정을 빨리 찾기 위한 인덱스
CREATE INDEX IF NOT EXISTS calendar_events_couple_end_date_idx
  ON public.calendar_events (couple_id, end_date)
  WHERE end_date IS NOT NULL;

-- 앱이 바뀐 컬럼을 바로 알아보도록 API 스키마 캐시를 새로 읽는다
NOTIFY pgrst, 'reload schema';
