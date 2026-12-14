# Project implementation rules

- Keep database permission regression checks in `supabase/tests` and run them with the approved migration executor; rollback test fixtures inside subtransactions so security checks do not leave user data behind.