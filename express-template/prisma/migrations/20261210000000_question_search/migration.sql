-- Full-text search over each question's text and answers.

CREATE EXTENSION IF NOT EXISTS unaccent;

-- English stemming, ignoring accents ("Bronte" finds "Brontë").
CREATE TEXT SEARCH CONFIGURATION qb_english (COPY = pg_catalog.english);
ALTER TEXT SEARCH CONFIGURATION qb_english
  ALTER MAPPING FOR hword, hword_part, word WITH unaccent, english_stem;

-- Removes the editor's markup. Formatting is removed without leaving a space,
-- so "<u>read</u>ing" stays one word.
CREATE FUNCTION qb_search_text(value text) RETURNS text AS $$
  SELECT regexp_replace(
           regexp_replace(
             regexp_replace(
               -- A pronunciation guide stands for its word.
               regexp_replace(coalesce(value, ''), '<PronunciationGuide\s+word="([^"]*)"[^>]*/>', '\1', 'g'),
               '\\?\[10[emh]?\\?\]|&#x20;|&nbsp;', ' ', 'g'),
             '</?(u|b|i|em|strong)>', '', 'gi'),
           '[*_`\\]', '', 'g')
$$ LANGUAGE sql IMMUTABLE;

ALTER TABLE "question" ADD COLUMN "search_vector" tsvector;

-- Answerlines get weight A (ranked first, and used by "Answerline only"), the rest B.
CREATE FUNCTION qb_refresh_question_search(target integer) RETURNS void AS $$
  UPDATE question q SET search_vector =
    setweight(to_tsvector('qb_english', qb_search_text(concat_ws(E'\n',
      (SELECT t.answer FROM tossup t WHERE t.question_id = q.id),
      (SELECT string_agg(p.answer, E'\n' ORDER BY p.part_number)
         FROM bonus b JOIN bonus_part p ON p.bonus_id = b.id WHERE b.question_id = q.id)
    ))), 'A') ||
    setweight(to_tsvector('qb_english', qb_search_text(concat_ws(E'\n',
      (SELECT t.question_text FROM tossup t WHERE t.question_id = q.id),
      (SELECT b.bonus_leadin FROM bonus b WHERE b.question_id = q.id),
      (SELECT string_agg(p.text, E'\n' ORDER BY p.part_number)
         FROM bonus b JOIN bonus_part p ON p.bonus_id = b.id WHERE b.question_id = q.id)
    ))), 'B')
  WHERE q.id = target
$$ LANGUAGE sql;

-- For tossup and bonus, which carry question_id themselves.
CREATE FUNCTION qb_question_child_changed() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN PERFORM qb_refresh_question_search(OLD.question_id); END IF;
  IF TG_OP <> 'DELETE' THEN PERFORM qb_refresh_question_search(NEW.question_id); END IF;
  RETURN NULL;
END
$$ LANGUAGE plpgsql;

-- For bonus parts, which reach their question through bonus.
CREATE FUNCTION qb_bonus_part_changed() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    PERFORM qb_refresh_question_search((SELECT question_id FROM bonus WHERE id = OLD.bonus_id));
  END IF;
  IF TG_OP <> 'DELETE' THEN
    PERFORM qb_refresh_question_search((SELECT question_id FROM bonus WHERE id = NEW.bonus_id));
  END IF;
  RETURN NULL;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER tossup_search AFTER INSERT OR UPDATE OR DELETE ON tossup
  FOR EACH ROW EXECUTE FUNCTION qb_question_child_changed();
CREATE TRIGGER bonus_search AFTER INSERT OR UPDATE OR DELETE ON bonus
  FOR EACH ROW EXECUTE FUNCTION qb_question_child_changed();
CREATE TRIGGER bonus_part_search AFTER INSERT OR UPDATE OR DELETE ON bonus_part
  FOR EACH ROW EXECUTE FUNCTION qb_bonus_part_changed();

-- Existing questions.
SELECT qb_refresh_question_search(id) FROM question;

CREATE INDEX "question_search_vector_idx" ON "question" USING GIN ("search_vector");
