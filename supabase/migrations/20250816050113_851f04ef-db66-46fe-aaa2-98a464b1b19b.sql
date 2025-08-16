-- Update existing 'agree' values to 'affirm' in matchmaking_queue
UPDATE matchmaking_queue SET side = 'affirm' WHERE side = 'agree';

-- Update existing 'disagree' values to 'negate' in matchmaking_queue  
UPDATE matchmaking_queue SET side = 'negate' WHERE side = 'disagree';