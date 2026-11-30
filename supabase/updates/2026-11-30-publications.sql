-- Research PDFs ("books") under the articles page (2026-11-30).
-- Run once in Supabase → SQL Editor. Afterwards everything is editable in the dashboard:
-- «الأبحاث (PDF)» → the heading and the list of PDFs (upload, reorder, show/hide, delete).
-- Safe to run again: existing rows and dashboard edits are kept.

begin;

-- 1) Table
create table if not exists public.publications (
  id           uuid primary key default gen_random_uuid(),
  title        jsonb not null default '{"ar":"","en":""}',
  description  jsonb not null default '{"ar":"","en":""}',
  tag          jsonb not null default '{"ar":"","en":""}',
  file_url     text not null check (file_url <> ''),
  cover_url    text,
  page_count   integer check (page_count is null or page_count > 0),
  file_size    bigint check (file_size is null or file_size > 0),
  is_published boolean not null default true,
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

drop trigger if exists publications_touch on public.publications;
create trigger publications_touch before update on public.publications
  for each row execute function public.touch_updated_at();

grant select on public.publications to anon, authenticated;
grant insert, update, delete on public.publications to authenticated;

alter table public.publications enable row level security;
drop policy if exists "public read" on public.publications;
create policy "public read" on public.publications for select to anon, authenticated using (is_published);
drop policy if exists "admin full access" on public.publications;
create policy "admin full access" on public.publications for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- 2) Storage: a public `documents` bucket for the PDFs (up to 25 MB each), writable by admins only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', true, 26214400, array['application/pdf'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "cms media: admins read"   on storage.objects;
drop policy if exists "cms media: admins upload" on storage.objects;
drop policy if exists "cms media: admins update" on storage.objects;
drop policy if exists "cms media: admins delete" on storage.objects;

create policy "cms media: admins read" on storage.objects
  for select to authenticated
  using (bucket_id in ('images', 'videos', 'documents') and (select public.is_admin()));

create policy "cms media: admins upload" on storage.objects
  for insert to authenticated
  with check (bucket_id in ('images', 'videos', 'documents') and (select public.is_admin()));

create policy "cms media: admins update" on storage.objects
  for update to authenticated
  using (bucket_id in ('images', 'videos', 'documents') and (select public.is_admin()))
  with check (bucket_id in ('images', 'videos', 'documents') and (select public.is_admin()));

create policy "cms media: admins delete" on storage.objects
  for delete to authenticated
  using (bucket_id in ('images', 'videos', 'documents') and (select public.is_admin()));

-- 3) Heading above the books (kept if it was already edited).
insert into public.page_sections (key, content)
values ('publications', '{"eyebrow":{"ar":"الأبحاث العلمية","en":"Scientific research"},"title":{"ar":"أبحاث ومنشورات علمية","en":"Research & Publications"},"description":{"ar":"دراسات وأبحاث علمية شارك فيها د. أحمد شولح في جراحة التجميل والترميم والطب التجديدي. تصفّحها صفحة بصفحة أو حمّلها بصيغة PDF.","en":"Scientific studies Dr. Ahmed Shoulah took part in, spanning plastic and reconstructive surgery and regenerative medicine. Browse them page by page or download the PDF."}}'::jsonb)
on conflict (key) do nothing;

-- 4) The seven research papers shipped with the site (files in /media/publications/).
insert into public.publications (id, title, description, tag, file_url, cover_url, page_count, file_size, is_published, sort_order) values
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1001', '{"ar":"Regenerative Medicine in Striae Distensae: Current Evidence, Therapeutic Rationale, and Future Perspectives","en":"Regenerative Medicine in Striae Distensae: Current Evidence, Therapeutic Rationale, and Future Perspectives"}'::jsonb, '{"ar":"مراجعة سردية للأساس العلاجي وتطبيقات وسلامة وحدود الطب التجديدي في علاج علامات التمدد.","en":"A narrative review of the therapeutic rationale, applications, safety and limits of regenerative medicine in treating striae distensae."}'::jsonb, '{"ar":"IJDVLS · 2026","en":"IJDVLS · 2026"}'::jsonb, '/media/publications/regenerative-medicine-striae-distensae.pdf', '/media/publications/regenerative-medicine-striae-distensae.jpg', 7, 250951, true, 0),
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1002', '{"ar":"The utility and outcomes of the temporalis muscle flap for palate reconstruction after maxillectomy for malignancy","en":"The utility and outcomes of the temporalis muscle flap for palate reconstruction after maxillectomy for malignancy"}'::jsonb, '{"ar":"دراسة توثّق فائدة ونتائج شريحة العضلة الصدغية في ترميم سقف الحلق بعد استئصال الفك العلوي بسبب الأورام.","en":"A study documenting the utility and outcomes of the temporalis muscle flap in reconstructing the palate after maxillectomy for malignancy."}'::jsonb, '{"ar":"Asian J Surg · 2024","en":"Asian J Surg · 2024"}'::jsonb, '/media/publications/temporalis-flap-palate-reconstruction.pdf', '/media/publications/temporalis-flap-palate-reconstruction.jpg', 7, 2985016, true, 1),
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1003', '{"ar":"Adipose mesenchymal stem cells combined with platelet-rich plasma accelerate diabetic wound healing by modulating the Notch pathway","en":"Adipose mesenchymal stem cells combined with platelet-rich plasma accelerate diabetic wound healing by modulating the Notch pathway"}'::jsonb, '{"ar":"الجمع بين الخلايا الجذعية الدهنية والبلازما الغنية بالصفائح يسرّع التئام جروح السكر في الفئران عبر مسار Notch.","en":"Combining adipose-derived stem cells with platelet-rich plasma speeds up diabetic wound healing in rats through the Notch pathway."}'::jsonb, '{"ar":"Stem Cell Res Ther · 2021","en":"Stem Cell Res Ther · 2021"}'::jsonb, '/media/publications/adsc-prp-diabetic-wound-notch.pdf', '/media/publications/adsc-prp-diabetic-wound-notch.jpg', 24, 15780922, true, 2),
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1004', '{"ar":"Functional Recellularization of Acellular Rat Liver Scaffold by Induced Pluripotent Stem Cells: Molecular Evidence for Wnt/B-Catenin Upregulation","en":"Functional Recellularization of Acellular Rat Liver Scaffold by Induced Pluripotent Stem Cells: Molecular Evidence for Wnt/B-Catenin Upregulation"}'::jsonb, '{"ar":"إعادة تعمير هيكل كبد فأر منزوع الخلايا بالخلايا الجذعية المحفَّزة متعددة القدرات، مع دليل جزيئي على تنشيط مسار Wnt/β-catenin.","en":"Repopulating an acellular rat liver scaffold with induced pluripotent stem cells, with molecular evidence of Wnt/β-catenin upregulation."}'::jsonb, '{"ar":"Cells · 2021","en":"Cells · 2021"}'::jsonb, '/media/publications/ipsc-liver-scaffold-wnt.pdf', '/media/publications/ipsc-liver-scaffold-wnt.jpg', 3, 1252267, true, 3),
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1005', '{"ar":"Oncoplastic Volume Replacement for Breast Cancer: Latissimus Dorsi Flap versus Thoracodorsal Artery Perforator Flap","en":"Oncoplastic Volume Replacement for Breast Cancer: Latissimus Dorsi Flap versus Thoracodorsal Artery Perforator Flap"}'::jsonb, '{"ar":"مقارنة شريحة العضلة الظهرية العريضة بشريحة TDAP في تعويض حجم الثدي بعد جراحات الحفاظ على الثدي: النتائج ورضا المريضات ووظيفة الكتف (٤٢ مريضة).","en":"Comparing the latissimus dorsi flap with the TDAP flap for volume replacement after breast-conserving surgery: outcomes, patient satisfaction and shoulder function (42 patients)."}'::jsonb, '{"ar":"PRS Global Open · 2019","en":"PRS Global Open · 2019"}'::jsonb, '/media/publications/oncoplastic-ld-vs-tdap-breast.pdf', '/media/publications/oncoplastic-ld-vs-tdap-breast.jpg', 7, 848132, true, 4),
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1006', '{"ar":"Functional and Aesthetic Outcomes of Reconstruction of Soft-Tissue Defects of the Heel with Free Flap","en":"Functional and Aesthetic Outcomes of Reconstruction of Soft-Tissue Defects of the Heel with Free Flap"}'::jsonb, '{"ar":"تقييم النتائج الوظيفية والجمالية لترميم عيوب الأنسجة الرخوة في الكعب بالشريحة الحرة (الساعد أو الفخذ الأمامي الجانبي) على ٢٥ مريضًا.","en":"Functional and aesthetic outcomes of reconstructing heel soft-tissue defects with a free radial forearm or anterolateral thigh flap in 25 patients."}'::jsonb, '{"ar":"JPRAS Open · 2019","en":"JPRAS Open · 2019"}'::jsonb, '/media/publications/free-flap-heel-reconstruction.pdf', '/media/publications/free-flap-heel-reconstruction.jpg', 10, 1258601, true, 5),
  ('5b0d1c3e-6a41-4f6e-9d2b-0c1a7e5f1007', '{"ar":"Outcome of Pedicled Thoracodorsal Artery Perforator Flap in the Surgical Treatment of Stage II and III Hidradenitis Suppurativa of Axilla","en":"Outcome of Pedicled Thoracodorsal Artery Perforator Flap in the Surgical Treatment of Stage II and III Hidradenitis Suppurativa of Axilla"}'::jsonb, '{"ar":"نتائج شريحة الشريان الثاقب الصدري الظهري (TDAP) في ترميم الإبط بعد الاستئصال الواسع لالتهاب الغدد العرقية القيحي (المرحلتان الثانية والثالثة) على ٢٠ مريضًا.","en":"Results of the pedicled thoracodorsal artery perforator (TDAP) flap in reconstructing the axilla after wide excision of stage II–III hidradenitis suppurativa in 20 patients."}'::jsonb, '{"ar":"Ann Plast Surg · 2018","en":"Ann Plast Surg · 2018"}'::jsonb, '/media/publications/tdap-flap-hidradenitis-axilla.pdf', '/media/publications/tdap-flap-hidradenitis-axilla.jpg', 6, 346592, true, 6)
on conflict (id) do nothing;

commit;
