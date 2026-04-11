-- Sınıflar tablosu
CREATE TABLE IF NOT EXISTS public.classes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Öğrenciler tablosu
CREATE TABLE IF NOT EXISTS public.students (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    class_id UUID REFERENCES public.classes(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Puanlar tablosu (Ezber, Yüzüne, Sınıf içi davranış)
-- Her öğrencinin bir günde sadece 1 adet kaydı (evaluation_date) olabilir. (UNIQUE constraint ile belirledik)
CREATE TABLE IF NOT EXISTS public.grades (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID REFERENCES public.students(id) ON DELETE CASCADE,
    evaluation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    ezber INT,
    yuzune INT,
    davranis INT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(student_id, evaluation_date)
);

-- Row Level Security (RLS) Aktif Etme
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grades ENABLE ROW LEVEL SECURITY;

-- Sisteme giriş yapmış okulumuzun yetkilisi/hocası olan her kullanıcının bu tablolarda tam yetkisi olsun
CREATE POLICY "Okul hocaları için sınıfları tam erişim" ON public.classes FOR ALL
    USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Okul hocaları için öğrencileri tam erişim" ON public.students FOR ALL
    USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "Okul hocaları için puanları tam erişim" ON public.grades FOR ALL
    USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
