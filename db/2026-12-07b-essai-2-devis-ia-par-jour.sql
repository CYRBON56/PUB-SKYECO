-- Essai gratuit 7 jours : 2 devis IA par jour maximum (07/12/2026).
-- Essai = abonnement Stripe pas encore actif et compte non offert.
-- Abonnés : 200 / 400 / 800 devis IA par mois selon le forfait (inchangé).
-- À exécuter une fois dans Supabase (projet ecosky-salesflow) > SQL Editor.

alter table public.map_comptes
  add column if not exists devis_ia_jour date,
  add column if not exists devis_ia_jour_nb integer not null default 0;

create or replace function public.map_compter_devis_ia(p_siret text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mois text := to_char(now() at time zone 'Europe/Paris', 'YYYY-MM');
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_forfait text; v_statut text; v_offert boolean;
  v_nb int; v_nbj int; v_max int; v_essai boolean;
begin
  select forfait, abonnement_statut, offert,
         case when devis_ia_mois = v_mois then devis_ia_nb else 0 end,
         case when devis_ia_jour = v_jour then devis_ia_jour_nb else 0 end
    into v_forfait, v_statut, v_offert, v_nb, v_nbj
    from map_comptes where siret = p_siret order by cree_le limit 1;
  if not found then return jsonb_build_object('compte', false); end if;

  v_essai := coalesce(v_statut, '') <> 'active' and coalesce(v_offert, false) = false;
  if v_essai then
    if v_nbj >= 2 then
      return jsonb_build_object('compte', true, 'autorise', false, 'essai', true, 'nb', v_nbj, 'max', 2);
    end if;
  else
    v_max := case lower(coalesce(v_forfait, 'starter')) when 'premium' then 800 when 'pro' then 400 else 200 end;
    if v_nb >= v_max then
      return jsonb_build_object('compte', true, 'autorise', false, 'essai', false, 'nb', v_nb, 'max', v_max);
    end if;
  end if;

  update map_comptes set devis_ia_mois = v_mois, devis_ia_nb = v_nb + 1,
                         devis_ia_jour = v_jour, devis_ia_jour_nb = v_nbj + 1
   where siret = p_siret;
  return jsonb_build_object('compte', true, 'autorise', true, 'essai', v_essai,
    'nb', case when v_essai then v_nbj + 1 else v_nb + 1 end,
    'max', case when v_essai then 2 else v_max end);
end $$;

revoke all on function public.map_compter_devis_ia(text) from public, anon, authenticated;
