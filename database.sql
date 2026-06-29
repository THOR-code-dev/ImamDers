-- =============================================
-- İMAM DERS - VERİTABANI ŞEMASI
-- =============================================

-- 1. Okullar tablosu
CREATE TABLE IF NOT EXISTS public.schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 2. Profiller tablosu (rol bilgisi)
-- Roller: super_admin | school_admin | teacher | parent
CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    full_name TEXT,
    role TEXT NOT NULL DEFAULT 'teacher' CHECK (role IN ('super_admin', 'school_admin', 'teacher', 'parent')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Yeni kullanıcı kaydında otomatik profil oluştur
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role)
  VALUES (NEW.id, NEW.raw_user_meta_data->>'full_name', COALESCE(NEW.raw_user_meta_data->>'role', 'teacher'));
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3. Okul Müdürü Atama Tablosu
CREATE TABLE IF NOT EXISTS public.school_admins (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, school_id)
);

-- 4. Öğretmen-Okul Atama Tablosu
CREATE TABLE IF NOT EXISTS public.teacher_schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, school_id)
);

-- 5. Sınıflar tablosu (Okula bağlı)
CREATE TABLE IF NOT EXISTS public.classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 6. Öğretmen-Sınıf Atama Tablosu
CREATE TABLE IF NOT EXISTS public.teacher_classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
    class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, class_id)
);

-- 7. Öğrenciler tablosu
CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    code TEXT UNIQUE DEFAULT 'STD-' || upper(substring(gen_random_uuid()::text from 1 for 6)),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- 8. Puanlar tablosu
CREATE TABLE IF NOT EXISTS public.grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
    evaluation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    ezber INT,
    yuzune INT,
    davranis INT,
    hadis BOOLEAN DEFAULT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(student_id, evaluation_date)
);

-- =============================================
-- ROL HELPER FONKSİYONU
-- =============================================
CREATE OR REPLACE FUNCTION public.get_user_role(uid UUID)
RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = uid;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- =============================================
-- ROW LEVEL SECURITY
-- =============================================
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.teacher_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;

-- 9. Veli-Öğrenci İlişkisi Tablosu
CREATE TABLE IF NOT EXISTS public.student_parents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
    parent_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    phone_number TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(student_id, parent_id)
);

-- 10. Yoklama Tablosu
CREATE TABLE IF NOT EXISTS public.attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
    attendance_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL CHECK (status IN ('present', 'absent', 'late', 'excused')),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(student_id, attendance_date)
);

-- 11. SMS Bildirim Günlüğü
CREATE TABLE IF NOT EXISTS public.sms_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
    phone_number TEXT NOT NULL,
    message TEXT NOT NULL,
    sent_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.student_parents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_logs ENABLE ROW LEVEL SECURITY;

-- 12. Helper ve RPC Fonksiyonları (RLS Döngüsünü Kırmak ve Güvenli Eşleştirme İçin)
CREATE OR REPLACE FUNCTION public.get_parent_student_ids(uid UUID)
RETURNS TABLE(student_id UUID) AS $$
  SELECT student_id FROM public.student_parents WHERE parent_id = uid;
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.link_student_by_code(
    student_code TEXT,
    parent_phone TEXT
) RETURNS TEXT AS $$
DECLARE
    found_student_id UUID;
    found_student_name TEXT;
BEGIN
    SELECT id, name INTO found_student_id, found_student_name
    FROM public.students
    WHERE code = UPPER(TRIM(student_code));

    IF found_student_id IS NULL THEN
        RAISE EXCEPTION 'Girilen öğrenci kodu geçerli değil.';
    END IF;

    INSERT INTO public.student_parents (student_id, parent_id, phone_number)
    VALUES (found_student_id, auth.uid(), parent_phone)
    ON CONFLICT (student_id, parent_id) DO UPDATE 
    SET phone_number = EXCLUDED.phone_number;

    RETURN found_student_name;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- (Politikalar migration dosyasında tanımlıdır)

-- 13. Admin Kimlik & Profil Yönetim Fonksiyonları ve Sütunları
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT;

-- Yeni kayıtlarda e-postayı da profiles tablosuna eşitlemek için trigger fonksiyonunu güncelle
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, role, email)
  VALUES (
    NEW.id, 
    NEW.raw_user_meta_data->>'full_name', 
    COALESCE(NEW.raw_user_meta_data->>'role', 'teacher'),
    NEW.email
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Mevcut kullanıcıların e-postalarını senkronize etme (bir kerelik)
UPDATE public.profiles p
SET email = u.email
FROM auth.users u
WHERE p.id = u.id AND p.email IS NULL;

-- Admin için kullanıcı silme RPC fonksiyonu
CREATE OR REPLACE FUNCTION public.delete_user_by_admin(target_user_id UUID)
RETURNS VOID AS $$
BEGIN
  -- İşlemi yapanın super_admin olup olmadığını kontrol et
  IF public.get_user_role(auth.uid()) <> 'super_admin' THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmamaktadır.';
  END IF;

  -- auth.users tablosundan sil (ilişkili tüm tablolardan ON DELETE CASCADE ile otomatik silinir)
  DELETE FROM auth.users WHERE id = target_user_id;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Admin için kullanıcı e-posta ve şifre güncelleme RPC fonksiyonu
CREATE OR REPLACE FUNCTION public.update_user_by_admin(
    target_user_id UUID,
    new_email TEXT,
    new_password TEXT
)
RETURNS VOID AS $$
BEGIN
  -- İşlemi yapanın super_admin olup olmadığını kontrol et
  IF public.get_user_role(auth.uid()) <> 'super_admin' THEN
    RAISE EXCEPTION 'Bu işlem için yetkiniz bulunmamaktadır.';
  END IF;

  -- E-posta güncelleniyorsa
  IF new_email IS NOT NULL AND new_email <> '' THEN
    UPDATE auth.users 
    SET email = new_email
    WHERE id = target_user_id;
    
    UPDATE public.profiles
    SET email = new_email
    WHERE id = target_user_id;
  END IF;

  -- Şifre güncelleniyorsa
  IF new_password IS NOT NULL AND new_password <> '' THEN
    UPDATE auth.users 
    SET encrypted_password = crypt(new_password, gen_salt('bf', 10)),
        updated_at = NOW()
    WHERE id = target_user_id;
  END IF;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- 14. Veli Cihaz Push Token Tablosu (Expo Push Bildirimleri İçin)
CREATE TABLE IF NOT EXISTS public.parent_push_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    push_token TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(user_id, push_token)
);

ALTER TABLE public.parent_push_tokens ENABLE ROW LEVEL SECURITY;

-- Veli kendi push tokenlarını ekleyebilir/silebilir
CREATE POLICY "Veliler kendi tokenlarını yönetebilir" ON public.parent_push_tokens
    FOR ALL
    TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

-- 15. Bildirimler Tablosu (ParentDashboard ve Öğretmenlerin bildirim geçmişi için)
CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    parent_id UUID REFERENCES auth.users(id) ON DELETE CASCADE NOT NULL,
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    is_read BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Okuma Politikası: Veliler kendi çocuklarının bildirimlerini, öğretmenler ve adminler tüm bildirimleri görebilir
CREATE POLICY "Bildirim okuma yetkisi" ON public.notifications
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = parent_id OR 
        public.get_user_role(auth.uid()) IN ('super_admin', 'school_admin', 'teacher')
    );

-- Ekleme Politikası: Öğretmenler ve adminler bildirim ekleyebilir
CREATE POLICY "Bildirim ekleme yetkisi" ON public.notifications
    FOR INSERT
    TO authenticated
    WITH CHECK (
        public.get_user_role(auth.uid()) IN ('super_admin', 'school_admin', 'teacher')
    );

-- Bildirim eklendiğinde Expo Push API'sine HTTP POST isteği gönderen tetikleyici
CREATE OR REPLACE FUNCTION public.send_push_notification_on_insert()
RETURNS TRIGGER AS $$
DECLARE
    parent_token_record RECORD;
    payload JSONB;
BEGIN
    -- Öğrenciye bağlı velilerin push tokenlarını döngüye al
    FOR parent_token_record IN
        SELECT pt.push_token 
        FROM public.parent_push_tokens pt
        JOIN public.student_parents sp ON sp.parent_id = pt.user_id
        WHERE sp.student_id = NEW.student_id
    LOOP
        -- Expo bildirim sunucusu için payload hazırla
        payload := jsonb_build_object(
            'to', parent_token_record.push_token,
            'title', NEW.title,
            'body', NEW.message,
            'sound', 'default',
            'data', jsonb_build_object('studentId', NEW.student_id)
        );

        -- HTTP POST ile asenkron istek at (pg_net eklentisi aracılığıyla)
        PERFORM net.http_post(
            url := 'https://exp.host/--/api/v2/push/send'::text,
            body := payload,
            headers := '{"Content-Type": "application/json"}'::jsonb
        );
    END LOOP;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- notifications tablosunda her yeni kayıtta push bildirimini tetikle
CREATE OR REPLACE TRIGGER on_notification_inserted
    AFTER INSERT ON public.notifications
    FOR EACH ROW
    EXECUTE FUNCTION public.send_push_notification_on_insert();


