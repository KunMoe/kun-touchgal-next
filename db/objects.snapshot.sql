-- 生成物, 不要手改。由 `pnpm db:snapshot` 从空库按序回放 db/migrations 后导出,
-- 只含 Prisma schema 声明不了的库级对象: 函数、触发器、CHECK 约束、视图, 以及部分索引、
-- 表达式索引与带非默认操作符类的索引。
-- 表、列与普通索引由 `pnpm db:verify --prisma` 对照 prisma/schema 比对。
-- `pnpm db:verify` 拿各环境的实际对象与本文件逐个比对, 它也是所装对象的版本标识。

-- function: game_comment_count_trg()
CREATE OR REPLACE FUNCTION public.game_comment_count_trg()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 0 AND NEW.resource_id IS NULL THEN
      UPDATE "game" SET comment_count = comment_count + 1 WHERE id = NEW.game_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 0 AND OLD.resource_id IS NULL THEN
      UPDATE "game" SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.game_id;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.game_id IS DISTINCT FROM OLD.game_id THEN
      IF OLD.status = 0 AND OLD.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = OLD.game_id;
      END IF;
      IF NEW.status = 0 AND NEW.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = comment_count + 1 WHERE id = NEW.game_id;
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 0 AND NEW.status <> 0 AND NEW.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = GREATEST(comment_count - 1, 0) WHERE id = NEW.game_id;
      ELSIF OLD.status <> 0 AND NEW.status = 0 AND NEW.resource_id IS NULL THEN
        UPDATE "game" SET comment_count = comment_count + 1 WHERE id = NEW.game_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$function$;

-- function: game_company_count_trg_del()
CREATE OR REPLACE FUNCTION public.game_company_count_trg_del()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT company_id AS fk, COUNT(*)::int AS c
    FROM old_rows GROUP BY company_id ORDER BY company_id
  LOOP
    UPDATE "game_company" SET count = GREATEST(count - r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- function: game_company_count_trg_ins()
CREATE OR REPLACE FUNCTION public.game_company_count_trg_ins()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT company_id AS fk, COUNT(*)::int AS c
    FROM new_rows GROUP BY company_id ORDER BY company_id
  LOOP
    UPDATE "game_company" SET count = count + r.c WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- function: game_company_count_trg_upd()
CREATE OR REPLACE FUNCTION public.game_company_count_trg_upd()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT fk, SUM(delta)::int AS c
    FROM (
      SELECT o.company_id AS fk, -1 AS delta
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.company_id IS DISTINCT FROM n.company_id
      UNION ALL
      SELECT n.company_id, 1
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.company_id IS DISTINCT FROM n.company_id
    ) s
    GROUP BY fk ORDER BY fk
  LOOP
    UPDATE "game_company" SET count = GREATEST(count + r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- function: game_favorite_count_trg()
CREATE OR REPLACE FUNCTION public.game_favorite_count_trg()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    UPDATE "game" SET favorite_count = favorite_count + 1 WHERE id = NEW.game_id;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    UPDATE "game" SET favorite_count = GREATEST(favorite_count - 1, 0) WHERE id = OLD.game_id;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' AND NEW.game_id IS DISTINCT FROM OLD.game_id THEN
    UPDATE "game" SET favorite_count = GREATEST(favorite_count - 1, 0) WHERE id = OLD.game_id;
    UPDATE "game" SET favorite_count = favorite_count + 1 WHERE id = NEW.game_id;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$function$;

-- function: game_rating_stat_weighted_trg()
CREATE OR REPLACE FUNCTION public.game_rating_stat_weighted_trg()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  NEW.weighted :=
    CASE WHEN NEW.count > 0
      THEN (NEW.count * NEW.avg_overall + 10 * 6.87) / (NEW.count + 10)
      ELSE 0
    END;
  RETURN NEW;
END;
$function$;

-- function: game_released_sort_trg()
CREATE OR REPLACE FUNCTION public.game_released_sort_trg()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF NEW.released ~ '^[0-9]{4}(-[0-9]{1,2}(-[0-9]{1,2})?)?$' THEN
    NEW.released_sort :=
      split_part(NEW.released, '-', 1)::int * 10000
      + COALESCE(NULLIF(split_part(NEW.released, '-', 2), '')::int, 0) * 100
      + COALESCE(NULLIF(split_part(NEW.released, '-', 3), '')::int, 0);
  ELSE
    NEW.released_sort := NULL;
  END IF;
  RETURN NEW;
END;
$function$;

-- function: game_resource_count_trg()
CREATE OR REPLACE FUNCTION public.game_resource_count_trg()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status = 0 THEN
      UPDATE "game" SET resource_count = resource_count + 1 WHERE id = NEW.game_id;
    END IF;
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    IF OLD.status = 0 THEN
      UPDATE "game" SET resource_count = GREATEST(resource_count - 1, 0) WHERE id = OLD.game_id;
    END IF;
    RETURN OLD;
  ELSIF TG_OP = 'UPDATE' THEN
    IF NEW.game_id IS DISTINCT FROM OLD.game_id THEN
      IF OLD.status = 0 THEN
        UPDATE "game" SET resource_count = GREATEST(resource_count - 1, 0) WHERE id = OLD.game_id;
      END IF;
      IF NEW.status = 0 THEN
        UPDATE "game" SET resource_count = resource_count + 1 WHERE id = NEW.game_id;
      END IF;
    ELSIF NEW.status IS DISTINCT FROM OLD.status THEN
      IF OLD.status = 0 AND NEW.status <> 0 THEN
        UPDATE "game" SET resource_count = GREATEST(resource_count - 1, 0) WHERE id = NEW.game_id;
      ELSIF OLD.status <> 0 AND NEW.status = 0 THEN
        UPDATE "game" SET resource_count = resource_count + 1 WHERE id = NEW.game_id;
      END IF;
    END IF;
    RETURN NEW;
  END IF;
  RETURN NULL;
END;
$function$;

-- function: game_tag_blocked_ids_trg_del()
CREATE OR REPLACE FUNCTION public.game_tag_blocked_ids_trg_del()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  deleted_ids integer[];
  r RECORD;
BEGIN
  SELECT array_agg(id) INTO deleted_ids FROM old_rows;
  IF deleted_ids IS NULL THEN
    RETURN NULL;
  END IF;

  FOR r IN
    SELECT id
    FROM "user"
    WHERE cardinality("blocked_tag_ids") > 0
      AND "blocked_tag_ids" && deleted_ids
    ORDER BY id
  LOOP
    UPDATE "user"
    SET "blocked_tag_ids" = ARRAY(
      SELECT t.tag_id
      FROM unnest("blocked_tag_ids") WITH ORDINALITY AS t(tag_id, ord)
      WHERE NOT (t.tag_id = ANY(deleted_ids))
      ORDER BY t.ord
    )
    WHERE id = r.id
      AND "blocked_tag_ids" && deleted_ids;
  END LOOP;

  RETURN NULL;
END;
$function$;

-- function: game_tag_count_trg_del()
CREATE OR REPLACE FUNCTION public.game_tag_count_trg_del()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tag_id AS fk, COUNT(*)::int AS c
    FROM old_rows GROUP BY tag_id ORDER BY tag_id
  LOOP
    UPDATE "game_tag" SET count = GREATEST(count - r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- function: game_tag_count_trg_ins()
CREATE OR REPLACE FUNCTION public.game_tag_count_trg_ins()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT tag_id AS fk, COUNT(*)::int AS c
    FROM new_rows GROUP BY tag_id ORDER BY tag_id
  LOOP
    UPDATE "game_tag" SET count = count + r.c WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- function: game_tag_count_trg_upd()
CREATE OR REPLACE FUNCTION public.game_tag_count_trg_upd()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT fk, SUM(delta)::int AS c
    FROM (
      SELECT o.tag_id AS fk, -1 AS delta
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.tag_id IS DISTINCT FROM n.tag_id
      UNION ALL
      SELECT n.tag_id, 1
      FROM old_rows o JOIN new_rows n USING (id)
      WHERE o.tag_id IS DISTINCT FROM n.tag_id
    ) s
    GROUP BY fk ORDER BY fk
  LOOP
    UPDATE "game_tag" SET count = GREATEST(count + r.c, 0) WHERE id = r.fk;
  END LOOP;
  RETURN NULL;
END;
$function$;

-- trigger: game.game_released_sort_trg
CREATE TRIGGER game_released_sort_trg BEFORE INSERT OR UPDATE OF released, released_sort ON public.game FOR EACH ROW EXECUTE FUNCTION public.game_released_sort_trg();

-- trigger: game_comment.game_comment_count_trg
CREATE TRIGGER game_comment_count_trg AFTER INSERT OR DELETE OR UPDATE OF game_id, status ON public.game_comment FOR EACH ROW EXECUTE FUNCTION public.game_comment_count_trg();

-- trigger: game_company_relation.game_company_count_trg_del
CREATE TRIGGER game_company_count_trg_del AFTER DELETE ON public.game_company_relation REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_company_count_trg_del();

-- trigger: game_company_relation.game_company_count_trg_ins
CREATE TRIGGER game_company_count_trg_ins AFTER INSERT ON public.game_company_relation REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_company_count_trg_ins();

-- trigger: game_company_relation.game_company_count_trg_upd
CREATE TRIGGER game_company_count_trg_upd AFTER UPDATE ON public.game_company_relation REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_company_count_trg_upd();

-- trigger: game_rating_stat.game_rating_stat_weighted_trg
CREATE TRIGGER game_rating_stat_weighted_trg BEFORE INSERT OR UPDATE OF avg_overall, count, weighted ON public.game_rating_stat FOR EACH ROW EXECUTE FUNCTION public.game_rating_stat_weighted_trg();

-- trigger: game_resource.game_resource_count_trg
CREATE TRIGGER game_resource_count_trg AFTER INSERT OR DELETE OR UPDATE OF game_id, status ON public.game_resource FOR EACH ROW EXECUTE FUNCTION public.game_resource_count_trg();

-- trigger: game_tag.game_tag_blocked_ids_trg_del
CREATE TRIGGER game_tag_blocked_ids_trg_del AFTER DELETE ON public.game_tag REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_tag_blocked_ids_trg_del();

-- trigger: game_tag_relation.game_tag_count_trg_del
CREATE TRIGGER game_tag_count_trg_del AFTER DELETE ON public.game_tag_relation REFERENCING OLD TABLE AS old_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_tag_count_trg_del();

-- trigger: game_tag_relation.game_tag_count_trg_ins
CREATE TRIGGER game_tag_count_trg_ins AFTER INSERT ON public.game_tag_relation REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_tag_count_trg_ins();

-- trigger: game_tag_relation.game_tag_count_trg_upd
CREATE TRIGGER game_tag_count_trg_upd AFTER UPDATE ON public.game_tag_relation REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION public.game_tag_count_trg_upd();

-- trigger: user_game_favorite_folder_relation.game_favorite_count_trg
CREATE TRIGGER game_favorite_count_trg AFTER INSERT OR DELETE OR UPDATE OF game_id ON public.user_game_favorite_folder_relation FOR EACH ROW EXECUTE FUNCTION public.game_favorite_count_trg();

-- index: game_released_idx
CREATE INDEX game_released_idx ON public.game USING btree (released text_pattern_ops);

-- index: game_vndb_id_solo_key
CREATE UNIQUE INDEX game_vndb_id_solo_key ON public.game USING btree (vndb_id) WHERE (vndb_relation_id IS NULL);

-- index: game_vndb_relation_id_solo_key
CREATE UNIQUE INDEX game_vndb_relation_id_solo_key ON public.game USING btree (vndb_relation_id) WHERE (vndb_id IS NULL);

-- index: user_blocked_tag_ids_gin_idx
CREATE INDEX user_blocked_tag_ids_gin_idx ON public."user" USING gin (blocked_tag_ids) WHERE (cardinality(blocked_tag_ids) > 0);

-- index: user_email_lower_key
CREATE UNIQUE INDEX user_email_lower_key ON public."user" USING btree (lower((email)::text));

-- index: user_name_lower_key
CREATE UNIQUE INDEX user_name_lower_key ON public."user" USING btree (lower((name)::text));

-- check: user_conversation.user_conversation_ends_ordered
ALTER TABLE public.user_conversation ADD CONSTRAINT user_conversation_ends_ordered CHECK ((user_a_id < user_b_id));
