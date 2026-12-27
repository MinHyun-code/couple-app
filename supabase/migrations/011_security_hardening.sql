-- ============================================================
-- 011: 출시 전 보안 보강
--
-- 1) 초대 코드 연동을 서버 함수(join_couple)로 옮기고, couples는 커플 당사자만 조회·수정
--    (이전: status='pending'이면 로그인 안 한 사람도 조회·수정 가능 → 남의 대기 중인 커플에 끼어들 수 있었음)
-- 2) Storage: 공개 키로 사진 파일 목록을 조회할 수 있던 정책 제거, 본인/커플 것만 허용
--    (버킷은 public 그대로 → 앱이 쓰는 공개 URL로 사진 보기는 계속 됨. 목록 조회·업로드만 제한)
-- 3) event_media 추가 시 내 커플 일정인지 확인
--
-- 주의: 이 SQL을 실행하면 앱 빌드 25 이하에서는 초대 코드 연동이 안 된다 (새 빌드 필요)
-- ============================================================

-- ------------------------------------------------------------
-- 1. 초대 코드 연동 함수
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.join_couple(p_code TEXT)
RETURNS public.couples
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  c   public.couples;
  uid UUID := auth.uid();
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION '로그인이 필요해요.';
  END IF;

  SELECT * INTO c FROM public.couples WHERE invite_code = lower(trim(p_code)) FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION '유효하지 않은 초대 코드예요.';
  END IF;
  IF c.status <> 'pending' THEN
    RAISE EXCEPTION '이미 사용된 초대 코드예요.';
  END IF;
  IF c.user1_id = uid THEN
    RAISE EXCEPTION '본인의 초대 코드는 사용할 수 없어요.';
  END IF;

  UPDATE public.couples SET user2_id = uid, status = 'active' WHERE id = c.id RETURNING * INTO c;
  RETURN c;
END;
$$;

REVOKE ALL ON FUNCTION public.join_couple(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_couple(TEXT) TO authenticated;

-- couples: 커플 당사자만
DROP POLICY IF EXISTS "couples_select" ON public.couples;
DROP POLICY IF EXISTS "couples_update" ON public.couples;
CREATE POLICY "couples_select" ON public.couples FOR SELECT TO authenticated
  USING (auth.uid() = user1_id OR auth.uid() = user2_id);
CREATE POLICY "couples_update" ON public.couples FOR UPDATE TO authenticated
  USING (auth.uid() = user1_id OR auth.uid() = user2_id)
  WITH CHECK (auth.uid() = user1_id OR auth.uid() = user2_id);

-- ------------------------------------------------------------
-- 2. Storage 정책 (avatars, event-images)
--    대시보드에서 만든 기존 정책은 이름을 알 수 없어서, 두 버킷을 가리키는 정책을 모두 지우고 새로 만든다
-- ------------------------------------------------------------
DO $$
DECLARE pol RECORD;
BEGIN
  FOR pol IN
    SELECT policyname FROM pg_policies
    WHERE schemaname = 'storage' AND tablename = 'objects'
      AND (coalesce(qual, '') || coalesce(with_check, '')) ~ '(avatars|event-images)'
  LOOP
    EXECUTE format('DROP POLICY %I ON storage.objects', pol.policyname);
  END LOOP;
END $$;

-- avatars/<내 user id>/avatar.jpg — 본인 폴더만 (upsert라 select·update도 필요)
CREATE POLICY "avatars_select_own" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars_insert_own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars_update_own" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text)
  WITH CHECK (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "avatars_delete_own" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'avatars' AND (storage.foldername(name))[1] = auth.uid()::text);

-- event-images/<일정 id>/… — 내 커플의 일정 폴더만
CREATE POLICY "event_images_select_couple" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'event-images' AND (storage.foldername(name))[1] IN (
    SELECT e.id::text FROM public.calendar_events e
    JOIN public.couples c ON c.id = e.couple_id
    WHERE auth.uid() IN (c.user1_id, c.user2_id)
  ));
CREATE POLICY "event_images_insert_couple" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'event-images' AND (storage.foldername(name))[1] IN (
    SELECT e.id::text FROM public.calendar_events e
    JOIN public.couples c ON c.id = e.couple_id
    WHERE auth.uid() IN (c.user1_id, c.user2_id)
  ));
CREATE POLICY "event_images_delete_couple" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'event-images' AND (storage.foldername(name))[1] IN (
    SELECT e.id::text FROM public.calendar_events e
    JOIN public.couples c ON c.id = e.couple_id
    WHERE auth.uid() IN (c.user1_id, c.user2_id)
  ));

-- ------------------------------------------------------------
-- 3. event_media: 내 커플 일정에만 추가
-- ------------------------------------------------------------
DROP POLICY IF EXISTS "media_insert" ON public.event_media;
CREATE POLICY "media_insert" ON public.event_media FOR INSERT TO authenticated
  WITH CHECK (
    added_by = auth.uid()
    AND event_id IN (
      SELECT id FROM public.calendar_events WHERE couple_id IN (
        SELECT id FROM public.couples WHERE user1_id = auth.uid() OR user2_id = auth.uid()
      )
    )
  );
