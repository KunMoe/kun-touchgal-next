-- 生成物, 不要手改。由 `pnpm db:snapshot` 从空库按序回放 db/migrations 后导出,
-- 只含 Prisma schema 看不见的库级对象: 函数、触发器、部分索引与表达式索引、CHECK 约束、视图。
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

-- function: legacy_patch_id_sync()
CREATE OR REPLACE FUNCTION public.legacy_patch_id_sync()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.game_id := COALESCE(NEW.game_id, NEW.patch_id);
    NEW.patch_id := NEW.game_id;
  ELSIF NEW.game_id IS DISTINCT FROM OLD.game_id THEN
    NEW.patch_id := NEW.game_id;
  ELSIF NEW.patch_id IS DISTINCT FROM OLD.patch_id THEN
    NEW.game_id := NEW.patch_id;
  END IF;
  RETURN NEW;
END;
$function$;

-- function: search_outbox_legacy_patch_id_ins()
CREATE OR REPLACE FUNCTION public.search_outbox_legacy_patch_id_ins()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
BEGIN
  IF TG_WHEN = 'BEFORE' THEN
    NEW.game_id := COALESCE(NEW.game_id, NEW.patch_id);
    RETURN NEW;
  END IF;
  UPDATE "search_outbox" SET patch_id = game_id WHERE game_id = NEW.game_id;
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

-- trigger: moderation_task.legacy_patch_id_sync
CREATE TRIGGER legacy_patch_id_sync BEFORE INSERT OR UPDATE OF game_id, patch_id ON public.moderation_task FOR EACH ROW EXECUTE FUNCTION public.legacy_patch_id_sync();

-- trigger: search_outbox.search_outbox_legacy_patch_id_after_ins
CREATE TRIGGER search_outbox_legacy_patch_id_after_ins AFTER INSERT ON public.search_outbox FOR EACH ROW WHEN ((new.patch_id IS NULL)) EXECUTE FUNCTION public.search_outbox_legacy_patch_id_ins();

-- trigger: search_outbox.search_outbox_legacy_patch_id_before_ins
CREATE TRIGGER search_outbox_legacy_patch_id_before_ins BEFORE INSERT ON public.search_outbox FOR EACH ROW EXECUTE FUNCTION public.search_outbox_legacy_patch_id_ins();

-- trigger: user_feedback.legacy_patch_id_sync
CREATE TRIGGER legacy_patch_id_sync BEFORE INSERT OR UPDATE OF game_id, patch_id ON public.user_feedback FOR EACH ROW EXECUTE FUNCTION public.legacy_patch_id_sync();

-- trigger: user_game_favorite_folder_relation.game_favorite_count_trg
CREATE TRIGGER game_favorite_count_trg AFTER INSERT OR DELETE OR UPDATE OF game_id ON public.user_game_favorite_folder_relation FOR EACH ROW EXECUTE FUNCTION public.game_favorite_count_trg();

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

-- view: patch
CREATE OR REPLACE VIEW public.patch AS
 SELECT id,
    unique_id,
    name,
    vndb_id,
    banner,
    introduction,
    released,
    content_limit,
    status,
    download,
    view,
    type,
    language,
    engine,
    platform,
    user_id,
    created,
    updated,
    resource_update_time,
    dlsite_code,
    vndb_relation_id,
    bangumi_id,
    steam_id,
    comment_count,
    favorite_count,
    resource_count,
    released_sort,
    official_link
   FROM public.game;

-- view: patch_alias
CREATE OR REPLACE VIEW public.patch_alias AS
 SELECT id,
    name,
    game_id AS patch_id,
    created,
    updated
   FROM public.game_alias;

-- view: patch_comment
CREATE OR REPLACE VIEW public.patch_comment AS
 SELECT id,
    content,
    edit,
    parent_id,
    user_id,
    game_id AS patch_id,
    created,
    updated,
    content_html,
    content_html_version,
    is_spoiler,
    status,
    resource_id
   FROM public.game_comment;

-- view: patch_company
CREATE OR REPLACE VIEW public.patch_company AS
 SELECT id,
    name,
    introduction,
    count,
    primary_language,
    official_website,
    parent_brand,
    alias,
    user_id,
    created,
    updated
   FROM public.game_company;

-- view: patch_company_relation
CREATE OR REPLACE VIEW public.patch_company_relation AS
 SELECT id,
    game_id AS patch_id,
    company_id,
    created,
    updated
   FROM public.game_company_relation;

-- view: patch_rating
CREATE OR REPLACE VIEW public.patch_rating AS
 SELECT id,
    recommend,
    overall,
    play_status,
    short_summary,
    spoiler_level,
    user_id,
    game_id AS patch_id,
    created,
    updated,
    status
   FROM public.game_rating;

-- view: patch_rating_like
CREATE OR REPLACE VIEW public.patch_rating_like AS
 SELECT id,
    game_rating_id AS patch_rating_id,
    user_id,
    created,
    updated
   FROM public.game_rating_like;

-- view: patch_rating_stat
CREATE OR REPLACE VIEW public.patch_rating_stat AS
 SELECT game_id AS patch_id,
    avg_overall,
    count,
    rec_strong_no,
    rec_no,
    rec_neutral,
    rec_yes,
    rec_strong_yes,
    o1,
    o2,
    o3,
    o4,
    o5,
    o6,
    o7,
    o8,
    o9,
    o10,
    created,
    updated
   FROM public.game_rating_stat;

-- view: patch_report
CREATE OR REPLACE VIEW public.patch_report AS
 SELECT id,
    target_type,
    status,
    reason,
    handler_reply,
    handled_at,
    sender_id,
    reported_user_id,
    handler_id,
    game_id AS patch_id,
    comment_id,
    rating_id,
    created,
    updated
   FROM public.game_report;

-- view: patch_resource
CREATE OR REPLACE VIEW public.patch_resource AS
 SELECT id,
    section,
    name,
    note,
    type,
    language,
    platform,
    download,
    status,
    user_id,
    game_id AS patch_id,
    created,
    updated,
    emulator_type,
    model_name
   FROM public.game_resource;

-- view: patch_resource_link
CREATE OR REPLACE VIEW public.patch_resource_link AS
 SELECT id,
    storage,
    size,
    code,
    password,
    hash,
    content,
    sort_order,
    download,
    resource_id,
    created,
    updated,
    s3_key
   FROM public.game_resource_link;

-- view: patch_tag
CREATE OR REPLACE VIEW public.patch_tag AS
 SELECT id,
    name,
    introduction,
    count,
    alias,
    user_id,
    created,
    updated,
    source,
    vndb_category,
    vndb_original_name,
    vndb_rating,
    vndb_spoiler
   FROM public.game_tag;

-- view: patch_tag_relation
CREATE OR REPLACE VIEW public.patch_tag_relation AS
 SELECT id,
    game_id AS patch_id,
    tag_id,
    created,
    updated
   FROM public.game_tag_relation;

-- view: user_patch_comment_like_relation
CREATE OR REPLACE VIEW public.user_patch_comment_like_relation AS
 SELECT id,
    user_id,
    comment_id,
    created,
    updated
   FROM public.user_game_comment_like_relation;

-- view: user_patch_favorite_folder
CREATE OR REPLACE VIEW public.user_patch_favorite_folder AS
 SELECT id,
    name,
    description,
    is_public,
    user_id,
    created,
    updated
   FROM public.user_game_favorite_folder;

-- view: user_patch_favorite_folder_relation
CREATE OR REPLACE VIEW public.user_patch_favorite_folder_relation AS
 SELECT id,
    folder_id,
    game_id AS patch_id,
    created,
    updated
   FROM public.user_game_favorite_folder_relation;

-- view: user_patch_resource_like_relation
CREATE OR REPLACE VIEW public.user_patch_resource_like_relation AS
 SELECT id,
    user_id,
    resource_id,
    created,
    updated
   FROM public.user_game_resource_like_relation;
