-- Extend role CHECK constraint to include 'closer_backend'
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_role_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_role_check
  CHECK (role IN ('admin', 'closer', 'closer_backend', 'setter', 'csm', 'head_csm', 'cm'));
