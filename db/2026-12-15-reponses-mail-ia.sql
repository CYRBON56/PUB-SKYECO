-- Réponses aux mails par l'IA, comprises dans le forfait Skyeco l'assistant pro (15/12/2026)
-- Starter : 200 / mois — Pro : 400 / mois — Premium : 800 / mois.
-- Compteur par SIRET, remis à zéro chaque mois (heure de Paris). Voir api/map-mail-repondre.js.

alter table public.map_comptes
  add column if not exists mail_ia_mois text,
  add column if not exists mail_ia_nb integer not null default 0;

create or replace function public.map_compter_reponses_mail(p_siret text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mois text := to_char(now() at time zone 'Europe/Paris', 'YYYY-MM');
  v_forfait text; v_nb int; v_max int;
begin
  select forfait, case when mail_ia_mois = v_mois then mail_ia_nb else 0 end
    into v_forfait, v_nb
    from map_comptes where siret = p_siret order by cree_le limit 1;
  if not found then return jsonb_build_object('compte', false); end if;
  v_max := case lower(coalesce(v_forfait, 'starter')) when 'premium' then 800 when 'pro' then 400 else 200 end;
  if v_nb >= v_max then
    return jsonb_build_object('compte', true, 'autorise', false, 'nb', v_nb, 'max', v_max);
  end if;
  update map_comptes set mail_ia_mois = v_mois, mail_ia_nb = v_nb + 1 where siret = p_siret;
  return jsonb_build_object('compte', true, 'autorise', true, 'nb', v_nb + 1, 'max', v_max);
end $$;

revoke all on function public.map_compter_reponses_mail(text) from public, anon, authenticated;
