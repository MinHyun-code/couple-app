-- ============================================================
-- 012: 캘린더 3개(나 / 상대 / 우리)로 나누기
--
-- owner_id 가 비어 있으면(NULL) "우리" 일정, 값이 있으면 그 사람의 개인 일정.
-- 기존 일정은 모두 NULL 이라 자동으로 "우리" 일정이 되고,
-- 이 컬럼을 모르는 이전 버전 앱도 그대로 동작한다 (새로 등록하면 "우리" 일정으로 들어감).
--
-- 개인 일정은 두 사람 모두 볼 수 있지만, 수정·삭제는 주인만 할 수 있다.
-- 여러 번 실행해도 안전합니다. Supabase SQL Editor에 붙여넣고 실행하세요.
-- ============================================================

ALTER TABLE public.calendar_events
  ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES public.users(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS calendar_events_couple_date_idx
  ON public.calendar_events (couple_id, event_date);

-- 추가: 우리 일정이거나 내 개인 일정만 (상대 이름으로 개인 일정을 만들 수 없게)
DROP POLICY IF EXISTS "events_insert" ON public.calendar_events;
CREATE POLICY "events_insert" ON public.calendar_events FOR INSERT
  WITH CHECK (
    couple_id IN (SELECT id FROM public.couples WHERE user1_id = auth.uid() OR user2_id = auth.uid())
    AND (owner_id IS NULL OR (owner_id = auth.uid() AND created_by = auth.uid()))
  );

-- 수정: 상대의 개인 일정은 볼 수만 있고 고칠 수 없다
DROP POLICY IF EXISTS "events_update" ON public.calendar_events;
CREATE POLICY "events_update" ON public.calendar_events FOR UPDATE
  USING (
    couple_id IN (SELECT id FROM public.couples WHERE user1_id = auth.uid() OR user2_id = auth.uid())
    AND (owner_id IS NULL OR owner_id = auth.uid())
  )
  WITH CHECK (
    couple_id IN (SELECT id FROM public.couples WHERE user1_id = auth.uid() OR user2_id = auth.uid())
    AND (owner_id IS NULL OR (owner_id = auth.uid() AND created_by = auth.uid()))
  );

-- 앱이 바뀐 컬럼을 바로 알아보도록 API 스키마 캐시를 새로 읽는다
NOTIFY pgrst, 'reload schema';
