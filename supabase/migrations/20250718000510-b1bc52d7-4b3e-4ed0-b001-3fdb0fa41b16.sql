-- Add result_processed column to prevent double processing
ALTER TABLE public.debates 
ADD COLUMN result_processed BOOLEAN DEFAULT FALSE;