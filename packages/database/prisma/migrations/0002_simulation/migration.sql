ALTER TABLE "Match" ADD COLUMN "nextDeliveryAt" timestamptz(3);
ALTER TABLE "Game" ADD COLUMN "state" jsonb, ADD COLUMN "firstSeq" integer;
CREATE UNIQUE INDEX "Game_matchId_firstSeq_key" ON "Game" ("matchId","firstSeq");
ALTER TABLE "Ball" ADD COLUMN "input" jsonb, ADD COLUMN "event" jsonb;
