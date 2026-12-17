create type public.app_role as enum ('admin');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role public.app_role not null,
  created_at timestamptz not null default now(),
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users can read own roles" on public.user_roles
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

insert into public.user_roles (user_id, role)
values ('bf73708e-d941-4c82-a37e-c2da90b7b681', 'admin')
on conflict (user_id, role) do nothing;

-- Sections
create table public.form_sections (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  title text not null,
  description text not null default '',
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
grant select on public.form_sections to anon;
grant select, insert, update, delete on public.form_sections to authenticated;
grant all on public.form_sections to service_role;
alter table public.form_sections enable row level security;
create policy "Public reads active sections" on public.form_sections
  for select to anon using (is_active);
create policy "Signed-in reads sections" on public.form_sections
  for select to authenticated using (is_active or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins insert sections" on public.form_sections
  for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update sections" on public.form_sections
  for update to authenticated using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete sections" on public.form_sections
  for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- Questions
create table public.form_questions (
  id uuid primary key default gen_random_uuid(),
  section_id uuid not null references public.form_sections(id) on delete cascade,
  key text not null unique,
  label text not null,
  help_text text not null default '',
  placeholder text not null default '',
  type text not null check (type in ('text','email','tel','textarea','select','radio','multiselect','file','consent')),
  options jsonb not null default '[]'::jsonb,
  required boolean not null default false,
  allow_other boolean not null default false,
  allow_unsure boolean not null default false,
  show_if jsonb,
  width text not null default 'full' check (width in ('full','half')),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index form_questions_section_idx on public.form_questions (section_id, sort_order);
grant select on public.form_questions to anon;
grant select, insert, update, delete on public.form_questions to authenticated;
grant all on public.form_questions to service_role;
alter table public.form_questions enable row level security;
create policy "Public reads active questions" on public.form_questions
  for select to anon using (is_active);
create policy "Signed-in reads questions" on public.form_questions
  for select to authenticated using (is_active or (select public.has_role((select auth.uid()), 'admin')));
create policy "Admins insert questions" on public.form_questions
  for insert to authenticated with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update questions" on public.form_questions
  for update to authenticated using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete questions" on public.form_questions
  for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

-- Submissions (no public policies: inserted only by the server after validation)
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  reference_code text not null unique,
  status text not null default 'new' check (status in ('new','in_review','quoted','follow_up','won','closed')),
  admin_notes text not null default '',
  company_name text not null default '',
  contact_name text not null default '',
  email text not null default '',
  phone text not null default '',
  country text not null default '',
  contact_consent boolean not null default false,
  answers jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index submissions_created_idx on public.submissions (created_at desc, id);
create index submissions_status_idx on public.submissions (status, created_at desc);
grant select, update, delete on public.submissions to authenticated;
grant all on public.submissions to service_role;
alter table public.submissions enable row level security;
create policy "Admins read submissions" on public.submissions
  for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins update submissions" on public.submissions
  for update to authenticated using ((select public.has_role((select auth.uid()), 'admin')))
  with check ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete submissions" on public.submissions
  for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create table public.submission_files (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references public.submissions(id) on delete cascade,
  storage_path text not null,
  file_name text not null,
  size_bytes bigint not null default 0,
  mime_type text not null default '',
  created_at timestamptz not null default now()
);
create index submission_files_submission_idx on public.submission_files (submission_id);
grant select, delete on public.submission_files to authenticated;
grant all on public.submission_files to service_role;
alter table public.submission_files enable row level security;
create policy "Admins read submission files" on public.submission_files
  for select to authenticated using ((select public.has_role((select auth.uid()), 'admin')));
create policy "Admins delete submission files" on public.submission_files
  for delete to authenticated using ((select public.has_role((select auth.uid()), 'admin')));

create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at = now(); return new; end $$;
create trigger form_sections_touch before update on public.form_sections for each row execute function public.touch_updated_at();
create trigger form_questions_touch before update on public.form_questions for each row execute function public.touch_updated_at();
create trigger submissions_touch before update on public.submissions for each row execute function public.touch_updated_at();

-- Private uploads: only admins can read them
create policy "Admins read questionnaire uploads" on storage.objects
  for select to authenticated
  using (bucket_id = 'questionnaire-uploads' and (select public.has_role((select auth.uid()), 'admin')));

-- Seed: sections
insert into public.form_sections (key, title, description, sort_order) values
  ('company', 'Company & contact', 'Tell us who you are so the right Grenergy engineer can follow up.', 10),
  ('application', 'Application', 'Where and how will the battery be used?', 20),
  ('battery', 'Voltage & capacity', 'LiFePO4 battery basics. If you are unsure, choose "Not sure / Please recommend" and we will propose a configuration.', 30),
  ('electrical', 'Electrical & mechanical', 'Current, charging, size and environment requirements.', 40),
  ('case', 'Case & terminals', 'Housing, branding and connection options.', 50),
  ('features', 'Smart features', 'BMS functions, communication and optional accessories.', 60),
  ('quantity', 'Quantities & timeline', 'Rough figures are fine. They help us plan samples and production.', 70),
  ('trade', 'Shipping & compliance', 'Import experience, trade terms and the documents your market requires.', 80),
  ('finish', 'Files & consent', 'Attach anything useful and confirm how we may contact you.', 90);

-- Seed: questions
insert into public.form_questions
  (section_id, key, label, help_text, placeholder, type, options, required, allow_other, allow_unsure, show_if, width, sort_order, is_locked)
select s.id, v.key, v.label, v.help_text, v.placeholder, v.type, v.options::jsonb, v.required, v.allow_other, v.allow_unsure, v.show_if::jsonb, v.width, v.sort_order, v.is_locked
from (values
  -- company
  ('company','company_name','Company name','','Your company','text','[]',true,false,false,null,'half',10,true),
  ('company','contact_name','Contact person','','Full name','text','[]',true,false,false,null,'half',20,true),
  ('company','job_title','Job title','','e.g. Purchasing Manager','text','[]',false,false,false,null,'half',30,false),
  ('company','email','Business email','','name@company.com','email','[]',true,false,false,null,'half',40,true),
  ('company','phone','Phone / WhatsApp','Include the country code.','+1 555 000 0000','tel','[]',false,false,false,null,'half',50,false),
  ('company','country','Country / region','','e.g. United States','text','[]',true,false,false,null,'half',60,true),
  ('company','website','Company website','','www.company.com','text','[]',false,false,false,null,'half',70,false),
  ('company','business_type','Business type','','','select','["Distributor / wholesaler","OEM / equipment manufacturer","System integrator / installer","Retailer / e-commerce seller","Fleet operator / end user"]',false,true,false,null,'half',80,false),
  -- application
  ('application','applications','What will the battery be used for?','Select all that apply.','','multiselect','["Golf cart / low-speed vehicle","RV / camper / caravan","Marine / trolling motor","Solar / home energy storage","Forklift / material handling","AGV / robotics","Floor cleaning machine","Aerial work platform","Telecom / UPS backup","Electric mobility (scooter, e-bike, wheelchair)","Not sure / Please recommend"]',true,true,false,null,'full',10,false),
  ('application','application_details','Describe the equipment or system','Model, motor or inverter power, typical daily use - anything that helps us size the battery.','e.g. 4-seat golf cart with 5 kW AC motor, used 6 hours per day','textarea','[]',false,false,false,null,'full',20,false),
  ('application','replacing_battery','Are you replacing an existing battery?','','','radio','["Yes - replacing lead-acid","Yes - replacing another lithium battery","No - new design","Not sure / Please recommend"]',false,false,false,null,'full',30,false),
  ('application','existing_battery','Existing battery details','Brand, model, voltage and capacity if known.','e.g. 6 x 8V 170Ah lead-acid','text','[]',false,false,false,'{"key":"replacing_battery","includes":["Yes - replacing lead-acid","Yes - replacing another lithium battery"]}','full',40,false),
  -- battery
  ('battery','nominal_voltage','Nominal system voltage','LiFePO4 nominal voltages are shown in brackets.','','radio','["12V (12.8V)","24V (25.6V)","36V (38.4V)","48V (51.2V)","60V (64V)","72V (76.8V)","Not sure / Please recommend"]',true,true,false,null,'full',10,false),
  ('battery','capacity','Capacity','','','radio','["50Ah","100Ah","105Ah","150Ah","200Ah","230Ah","280Ah","300Ah","Not sure / Please recommend"]',true,true,false,null,'full',20,false),
  ('battery','connection','Series / parallel connection needed?','Tell us if several batteries will be connected together.','','radio','["No - single battery","Series connection","Parallel connection","Both series and parallel","Not sure / Please recommend"]',false,false,false,null,'full',30,false),
  ('battery','batteries_per_system','Batteries per system','','e.g. 4','text','[]',false,false,true,null,'half',40,false),
  ('battery','runtime_target','Target runtime or range','','e.g. 8 hours or 60 km per charge','text','[]',false,false,true,null,'half',50,false),
  -- electrical
  ('electrical','continuous_current','Continuous discharge current (A)','','e.g. 100','text','[]',false,false,true,null,'half',10,false),
  ('electrical','peak_current','Peak discharge current and duration','','e.g. 300A for 10 seconds','text','[]',false,false,true,null,'half',20,false),
  ('electrical','charge_current','Charging current / charger','Charger brand, model or charging current if known.','e.g. 48V 25A on-board charger','text','[]',false,false,true,null,'half',30,false),
  ('electrical','load_details','Motor controller / inverter','Brand and rated power of the main load.','e.g. 400A controller, 5 kW motor','text','[]',false,false,true,null,'half',40,false),
  ('electrical','max_dimensions','Maximum dimensions L x W x H (mm)','The space available for the battery.','e.g. 520 x 270 x 220','text','[]',false,false,true,null,'half',50,false),
  ('electrical','max_weight','Maximum weight (kg)','','e.g. 45','text','[]',false,false,true,null,'half',60,false),
  ('electrical','temperature','Operating environment','','','radio','["Standard (0 to 45 C charging)","Cold climate - charging below 0 C needed","Hot climate - above 45 C ambient","Not sure / Please recommend"]',false,false,false,null,'full',70,false),
  ('electrical','ip_rating','Ingress protection','','','radio','["IP54","IP65","IP67","Not sure / Please recommend"]',false,true,false,null,'full',80,false),
  -- case
  ('case','case_material','Case material','','','radio','["ABS plastic","Sheet metal / steel","Aluminium","Not sure / Please recommend"]',false,true,false,null,'full',10,false),
  ('case','branding','Branding','','','radio','["Grenergy standard branding","Neutral - no logo","Custom logo / label (OEM)","Not sure / Please recommend"]',false,false,false,null,'full',20,false),
  ('case','case_color','Case colour preference','','e.g. black, blue, RAL 5010','text','[]',false,false,true,null,'half',30,false),
  ('case','terminal_type','Terminal type','','','radio','["M6 bolt","M8 bolt","M10 bolt","Anderson connector","Automotive post (SAE)","Not sure / Please recommend"]',false,true,false,null,'full',40,false),
  ('case','mounting_notes','Handles, mounting or cable requirements','','e.g. carry handles, hold-down brackets, 500 mm output cable','textarea','[]',false,false,false,null,'full',50,false),
  -- features
  ('features','bluetooth','Bluetooth monitoring (mobile app)','','','radio','["Yes","No","Not sure / Please recommend"]',false,false,false,null,'full',10,false),
  ('features','balancing','Cell balancing','Passive balancing suits most applications. Active balancing transfers energy between cells and is useful for large packs.','','radio','["Passive balancing","Active balancing","Not sure / Please recommend"]',false,false,false,null,'full',20,false),
  ('features','lcd','LCD display','','','radio','["No display","Built-in display on the battery","External / remote display","Not sure / Please recommend"]',false,false,false,null,'full',30,false),
  ('features','communication','Communication interface','Select all that apply.','','multiselect','["CAN","RS485","RS232","None needed","Not sure / Please recommend"]',false,false,false,null,'full',40,false),
  ('features','communication_details','What should the battery communicate with?','Inverter, charger or controller brand and protocol if known.','e.g. Victron inverter via CAN','text','[]',false,false,true,'{"key":"communication","includes":["CAN","RS485","RS232"]}','full',50,false),
  ('features','self_heating','Self-heating for low-temperature charging','','','radio','["Yes","No","Not sure / Please recommend"]',false,false,false,null,'full',60,false),
  ('features','dcdc_converter','Golf cart DC-DC converter','Steps the pack voltage down to power lights and 12V accessories.','','radio','["Yes","No","Not applicable","Not sure / Please recommend"]',false,false,false,null,'full',70,false),
  ('features','dcdc_output','DC-DC converter output','','e.g. 12V 30A','text','[]',false,false,true,'{"key":"dcdc_converter","includes":["Yes"]}','half',80,false),
  ('features','other_features','Other features or accessories','','e.g. charger, battery gauge, mounting kit','textarea','[]',false,false,false,null,'full',90,false),
  -- quantity
  ('quantity','sample_qty','Sample quantity','','e.g. 2 pcs','text','[]',false,false,true,null,'half',10,false),
  ('quantity','first_order_qty','First order quantity','','e.g. 50 pcs','text','[]',false,false,true,null,'half',20,false),
  ('quantity','monthly_qty','Expected monthly quantity','','e.g. 100 pcs','text','[]',false,false,true,null,'half',30,false),
  ('quantity','annual_qty','Expected annual quantity','','e.g. 1,200 pcs','text','[]',false,false,true,null,'half',40,false),
  ('quantity','timeline','Buying timeline','','','radio','["Immediately","Within 1-3 months","Within 3-6 months","Within 6-12 months","Researching only","Not sure"]',false,false,false,null,'full',50,false),
  ('quantity','target_price','Target price or budget','Optional.','e.g. USD 900 per unit','text','[]',false,false,false,null,'half',60,false),
  -- trade
  ('trade','import_experience','Experience importing from overseas','','','radio','["Yes - we import regularly","Occasionally","This would be our first import","Not sure"]',false,false,false,null,'full',10,false),
  ('trade','freight_forwarder','Do you have a freight forwarder?','','','radio','["Yes","No","No - please recommend"]',false,false,false,null,'full',20,false),
  ('trade','incoterms','Preferred Incoterms','','','radio','["EXW","FOB","CFR","CIF","DAP","DDP","Not sure / Please recommend"]',false,false,false,null,'full',30,false),
  ('trade','destination','Destination port or city','','e.g. Port of Los Angeles','text','[]',false,false,false,null,'half',40,false),
  ('trade','certifications_required','Certifications your market requires','Select what you need. This tells us your requirements; availability is confirmed for each product in our reply.','','multiselect','["UN38.3","CE","UKCA","UL","IEC 62619","FCC","RoHS","KC","PSE","None","Not sure / Please recommend"]',false,true,false,null,'full',50,false),
  ('trade','transport_documents','Transport documents you need','Select all that apply.','','multiselect','["MSDS / SDS","UN38.3 test summary","Sea transport appraisal report","Air transport appraisal report","Dangerous goods declaration","Certificate of origin","Commercial invoice and packing list","Not sure / Please recommend"]',false,true,false,null,'full',60,false),
  ('trade','compliance_notes','Other compliance or labelling requirements','','e.g. local language labels, customs codes','textarea','[]',false,false,false,null,'full',70,false),
  -- finish
  ('finish','attachments','Upload files','Drawings, photos, datasheets or specifications. Up to 10 files, 20 MB each (PDF, images, Word, Excel, CSV, TXT, ZIP).','','file','[]',false,false,false,null,'full',10,true),
  ('finish','comments','Anything else we should know?','','','textarea','[]',false,false,false,null,'full',20,false),
  ('finish','preferred_contact','Preferred contact method','','','radio','["Email","Phone call","WhatsApp","WeChat","No preference"]',false,false,false,null,'full',30,false),
  ('finish','contact_consent','I agree that Grenergy may contact me about this enquiry using the details I provided.','','','consent','[]',true,false,false,null,'full',40,true)
) as v(section_key, key, label, help_text, placeholder, type, options, required, allow_other, allow_unsure, show_if, width, sort_order, is_locked)
join public.form_sections s on s.key = v.section_key;