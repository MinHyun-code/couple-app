-- ============================================================
-- 일정 사진 순서 변경 기능
-- event_media.sort_order는 처음부터 있던 컬럼이지만 UPDATE 정책이 없어서
-- 사진 순서를 저장할 수 없었음 → 같은 커플이면 수정 가능하도록 정책 추가
-- 기존 사진은 올린 순서(created_at)대로 sort_order를 채움
-- 여러 번 실행해도 안전합니다
-- Supabase SQL Editor에 붙여넣고 실행하세요
-- ============================================================

DROP POLICY IF EXISTS "media_update" ON public.event_media;
CREATE POLICY "media_update" ON public.event_media FOR UPDATE
  USING (event_id IN (
    SELECT id FROM public.calendar_events WHERE couple_id IN (
      SELECT id FROM public.couples WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
  ))
  WITH CHECK (event_id IN (
    SELECT id FROM public.calendar_events WHERE couple_id IN (
      SELECT id FROM public.couples WHERE user1_id = auth.uid() OR user2_id = auth.uid()
    )
  ));

-- 기존 사진: 일정별로 올린 순서대로 0, 1, 2 ... (아직 전부 0인 일정만)
UPDATE public.event_media m
SET sort_order = r.rn - 1
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY event_id ORDER BY created_at, id) AS rn
  FROM public.event_media
  WHERE event_id IN (
    SELECT event_id FROM public.event_media GROUP BY event_id HAVING MAX(sort_order) = 0
  )
) r
WHERE m.id = r.id;
