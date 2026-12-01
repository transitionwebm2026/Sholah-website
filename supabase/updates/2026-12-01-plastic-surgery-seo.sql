-- SEO / wording fix: the site said "consultant of general & laparoscopic surgery" in the search /
-- WhatsApp / Facebook previews, but Dr. Ahmed is a plastic, reconstructive & burn surgeon (2026-12-01).
-- Run once in Supabase → SQL Editor, then rebuild + upload the site (the meta tags are written at build time).
-- Safe to run again.
--
-- What it changes:
--   1) page titles + descriptions (the text shown by Google, WhatsApp, Facebook…) for home/about/services/articles/videos/reviews
--   2) the footer sentence, the doctor's photo alt text
--   3) the heading text of the "featured procedures" block on the home page (it still talked about laparoscopy)
--   4) two home-page FAQs that were about laparoscopic surgery (they are also sent to Google as FAQ data)
--   5) the 7 article URLs (they still said gallbladder / hernia / thyroid…) — old links are redirected by public/.htaccess
--   6) internal ids of the 4 specialties and 16 procedures (anchors like /services#hernia → /services#reconstructive-burn-surgery)

begin;

-- 1) Page SEO ----------------------------------------------------------------------------------
update public.hero_sections set
  meta_title = jsonb_build_object(
    'ar', 'د. أحمد شولح | استشاري جراحة التجميل والإصلاح والحروق',
    'en', 'Dr. Ahmed Shoulah | Consultant Plastic, Reconstructive & Burn Surgeon'),
  meta_description = jsonb_build_object(
    'ar', 'أستاذ مساعد جراحة التجميل والإصلاح والحروق بجامعة بنها. جراحات التجميل والثدي والترميم واليد والميكروسكوب بخبرة تتجاوز 20 عامًا. احجز استشارتك الآن.',
    'en', 'Assistant Professor of Plastic, Reconstructive & Burn Surgery. Cosmetic, breast, reconstructive and hand surgery with 20+ years of experience. Book your consultation.')
where page = 'home';

update public.hero_sections set
  meta_title = jsonb_build_object('ar', 'عن الدكتور', 'en', 'About the Doctor'),
  meta_description = jsonb_build_object(
    'ar', 'تعرّف على د. أحمد شولح: المؤهلات العلمية، والمسيرة المهنية، والشهادات، ومجالات الخبرة في جراحة التجميل والإصلاح والحروق وجراحات اليد.',
    'en', 'Meet Dr. Ahmed Shoulah: qualifications, career milestones, certificates and areas of expertise in plastic, reconstructive and burn surgery and hand surgery.')
where page = 'about';

update public.hero_sections set
  meta_title = jsonb_build_object('ar', 'خدمات جراحة التجميل والإصلاح', 'en', 'Plastic & Reconstructive Surgery Services'),
  meta_description = jsonb_build_object(
    'ar', 'جراحات التجميل وتنسيق القوام، وجراحات الثدي المتقدمة، والجراحات الإصلاحية والترميمية والحروق، وجراحات اليد والميكروسكوب بأحدث التقنيات.',
    'en', 'Aesthetic plastic surgery and body contouring, advanced breast surgery, reconstructive and burn surgery, and hand surgery and microsurgery with modern techniques.')
where page = 'services';

update public.hero_sections set
  meta_description = jsonb_build_object(
    'ar', 'مقالات طبية موثوقة عن جراحات التجميل والإصلاح والحروق وجراحات الثدي واليد، وأعراض الحالات وخيارات العلاج وفترة التعافي.',
    'en', 'Reliable medical articles about plastic, reconstructive and burn surgery, breast and hand surgery: conditions, treatment options and recovery.')
where page = 'articles';

update public.hero_sections set
  meta_description = jsonb_build_object(
    'ar', 'فيديوهات توعوية قصيرة يقدمها الطبيب لشرح جراحات التجميل والإصلاح والحروق واليد، والتحضير للعملية وفترة التعافي.',
    'en', 'Short, doctor-led educational videos explaining plastic, reconstructive, burn and hand surgery, preparation and recovery.')
where page = 'videos';

update public.hero_sections set
  meta_description = jsonb_build_object(
    'ar', 'اقرأ تجارب مرضى أجروا جراحات التجميل والثدي والإصلاح والترميم وجراحات اليد مع د. أحمد شولح.',
    'en', 'Read the experiences of patients treated by Dr. Ahmed Shoulah for plastic, breast, reconstructive and hand surgery.')
where page = 'reviews';

-- 2) Footer sentence + photo alt text ----------------------------------------------------------
update public.site_settings set
  footer = jsonb_set(footer, '{about}', jsonb_build_object(
    'ar', 'استشاري جراحة التجميل والإصلاح والحروق، يقدّم رعاية جراحية آمنة وحديثة تجمع بين الوظيفة والمظهر، مع متابعة شخصية لكل مريض.',
    'en', 'Consultant plastic, reconstructive and burn surgeon offering safe, modern surgical care that balances function and appearance, with personal follow-up for every patient.'))
where id = 1;

update public.doctors_profile set
  image_alt = jsonb_build_object(
    'ar', 'صورة د. أحمد شولح، استشاري جراحة التجميل والإصلاح والحروق',
    'en', 'Portrait of Dr. Ahmed Shoulah, consultant plastic, reconstructive and burn surgeon')
where id = 1;

-- 3) Home page: "featured procedures" heading ---------------------------------------------------
update public.page_sections set
  content = (content - 'items') || jsonb_build_object(
    'description', jsonb_build_object(
      'ar', 'جراحات متخصصة في التجميل والإصلاح والثدي واليد، تُخطَّط بدقة لتحقيق أفضل نتيجة وظيفية وجمالية.',
      'en', 'Specialised plastic, reconstructive, breast and hand procedures, carefully planned for the best functional and aesthetic result.'))
where key = 'home.surgeries';

-- 4) Home FAQs that were about laparoscopic surgery ----------------------------------------------
update public.faqs set
  question = jsonb_build_object(
    'ar', 'كم تستغرق فترة التعافي بعد عمليات التجميل والإصلاح؟',
    'en', 'How long is recovery after plastic and reconstructive surgery?'),
  answer = jsonb_build_object(
    'ar', 'تختلف المدة حسب نوع العملية وحالتك الصحية؛ فبعض الجراحات تُجرى في اليوم الواحد ويعود المريض لأنشطته الخفيفة خلال أيام، وبعضها يحتاج إقامة قصيرة وأسابيع للتعافي الكامل. يحدد الطبيب المدة المتوقعة لحالتك بدقة في الاستشارة.',
    'en', 'It depends on the procedure and your general health: some operations are day-case and you return to light activity within days, others need a short hospital stay and several weeks to recover fully. The doctor will give you the expected timeline for your case at the consultation.')
where id = '4157bf1b-4294-4395-a5f8-821dac1c30b0';

update public.faqs set
  answer = jsonb_build_object(
    'ar', 'أي جراحة يتبعها أثر للجرح، لكننا نحرص على وضعه في الثنيات الطبيعية للجلد كلما أمكن، وباستخدام تقنيات دقيقة تجعله يتلاشى تدريجيًا خلال أشهر. ويختلف شكل الندبة من شخص لآخر، ويُناقش معك ذلك قبل العملية.',
    'en', 'Every operation leaves some mark, but incisions are placed in natural skin creases whenever possible and closed with fine techniques so the scar fades gradually over months. Scarring varies from person to person and is discussed with you before surgery.')
where id = 'f2f67131-fc91-4c61-ab2b-af9ac76328c8';

-- 5) Article URLs that matched the old general-surgery template ----------------------------------
update public.articles a set slug = m.new_slug
from (values
  ('laparoscopic-gallbladder-removal-guide', 'hand-tendon-injuries-finger-movement'),
  ('inguinal-hernia-when-to-operate',        'peripheral-nerve-injuries-surgery'),
  ('hemorrhoids-modern-treatment',           'old-burn-scars-reconstruction'),
  ('thyroid-nodules-explained',              'tissue-reconstruction-after-trauma'),
  ('preparing-for-surgery-checklist',        'breast-reconstruction-after-mastectomy'),
  ('appendicitis-warning-signs',             'rhinoplasty-appearance-and-breathing'),
  ('recovery-after-abdominal-surgery',       'tummy-tuck-vs-liposuction')
) as m(old_slug, new_slug)
where a.slug = m.old_slug
  and not exists (select 1 from public.articles x where x.slug = m.new_slug);

-- 6) Specialty / procedure ids (only used as page anchors) -------------------------------------
update public.surgeries_services s set slug = m.new_slug
from (values
  ('laparoscopic', 'hand-surgery-microsurgery'),
  ('hernia',       'reconstructive-burn-surgery'),
  ('anorectal',    'breast-surgery'),
  ('endocrine',    'aesthetic-plastic-surgery')
) as m(old_slug, new_slug)
where s.slug = m.old_slug;

update public.surgery_procedures p set slug = m.new_slug
from (values
  ('inguinal-hernia',        'burn-scar-reconstruction'),
  ('anal-fistula',           'breast-reduction'),
  ('hemithyroidectomy',      'otoplasty'),
  ('umbilical-hernia',       'post-traumatic-reconstruction'),
  ('anti-reflux',            'hand-nerve-decompression'),
  ('anal-fissure',           'breast-deformity-correction'),
  ('incisional-hernia',      'skin-grafts-and-flaps'),
  ('diastasis-recti',        'post-tumor-reconstruction'),
  ('diagnostic-laparoscopy', 'finger-limb-replantation'),
  ('appendectomy',           'peripheral-nerve-repair'),
  ('cholecystectomy',        'hand-tendon-repair'),
  ('hemorrhoids-laser',      'breast-reconstruction'),
  ('total-thyroidectomy',    'rhinoplasty'),
  ('pilonidal-sinus',        'mastopexy'),
  ('parathyroidectomy',      'abdominoplasty'),
  ('adrenalectomy',          'liposuction-body-contouring')
) as m(old_slug, new_slug)
where p.slug = m.old_slug;

-- the home page picks its specialties by slug
update public.page_sections set
  content = jsonb_set(content, '{services}', coalesce((
    select jsonb_agg(coalesce(m.new_slug, e.v) order by e.ord)
    from jsonb_array_elements_text(content -> 'services') with ordinality as e(v, ord)
    left join (values
      ('laparoscopic', 'hand-surgery-microsurgery'),
      ('hernia',       'reconstructive-burn-surgery'),
      ('anorectal',    'breast-surgery'),
      ('endocrine',    'aesthetic-plastic-surgery')
    ) as m(old_slug, new_slug) on m.old_slug = e.v
  ), '[]'::jsonb))
where key = 'home.surgeries' and jsonb_typeof(content -> 'services') = 'array';

-- old links stored in the (no longer displayed) expertise cards
update public.doctors_profile set
  expertise = replace(replace(replace(replace(expertise::text,
    'services#laparoscopic"', 'services#hand-surgery-microsurgery"'),
    'services#hernia"',       'services#reconstructive-burn-surgery"'),
    'services#anorectal"',    'services#breast-surgery"'),
    'services#endocrine"',    'services#aesthetic-plastic-surgery"')::jsonb
where id = 1;

commit;

-- Check afterwards (should show plastic-surgery wording only):
--   select page, meta_title->>'ar' as title, meta_description->>'ar' as description from public.hero_sections order by page;
--   select slug, title->>'ar' from public.articles order by published_at desc;
