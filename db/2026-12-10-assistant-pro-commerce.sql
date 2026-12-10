-- Skyeco l'assistant pro – Commerce (10/12/2026)
-- Précommandes, fichier clients et envois de SMS groupés des commerces.
-- Accès depuis l'appli par des fonctions RPC protégées par la clé du compte (comme map_etat_*).

create table if not exists public.map_precommandes (
  id uuid primary key default gen_random_uuid(),
  compte_cle text not null references public.map_comptes(cle) on delete cascade,
  client_nom text,
  client_tel text,
  contenu text not null,
  retrait date,
  heure text,
  statut text not null default 'a_preparer' check (statut in ('a_preparer','pret','retire','annule')),
  source text not null default 'manuel',
  rappel_envoye boolean not null default false,
  call_sid text,
  cree_le timestamptz not null default now()
);
create index if not exists map_precommandes_compte on public.map_precommandes(compte_cle, retrait);
alter table public.map_precommandes enable row level security;

create table if not exists public.map_clients_commerce (
  id uuid primary key default gen_random_uuid(),
  compte_cle text not null references public.map_comptes(cle) on delete cascade,
  nom text,
  tel text not null,
  email text,
  note text,
  source text not null default 'manuel',
  desinscrit boolean not null default false,
  cree_le timestamptz not null default now(),
  unique (compte_cle, tel)
);
alter table public.map_clients_commerce enable row level security;

create table if not exists public.map_envois_sms (
  id uuid primary key default gen_random_uuid(),
  compte_cle text not null references public.map_comptes(cle) on delete cascade,
  texte text not null,
  nb integer not null default 0,
  cree_le timestamptz not null default now()
);
alter table public.map_envois_sms enable row level security;

-- Numéro au format +33
create or replace function public.map_tel_e164(t text) returns text language sql immutable as $$
  select case
    when d ~ '^33\d{9}$' then '+' || d
    when d ~ '^0\d{9}$' then '+33' || substr(d, 2)
    else null end
  from (select regexp_replace(coalesce(t,''), '\D', '', 'g') d) x
$$;

create or replace function public.map_com_compte_ok(p_cle text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from map_comptes where cle = p_cle and coalesce(arrete,false) = false)
$$;

-- ===== Précommandes =====
create or replace function public.map_com_precommandes(p_cle text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not map_com_compte_ok(p_cle) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) - 'compte_cle' order by p.retrait nulls last, p.heure, p.cree_le)
    from map_precommandes p where p.compte_cle = p_cle and (p.retrait is null or p.retrait >= current_date - 7)), '[]'::jsonb);
end $$;

create or replace function public.map_com_precommande_sauver(p_cle text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r map_precommandes; v_tel text := map_tel_e164(p->>'client_tel');
begin
  if not map_com_compte_ok(p_cle) then return jsonb_build_object('ok',false,'erreur','Compte introuvable'); end if;
  if coalesce(trim(p->>'contenu'),'') = '' then return jsonb_build_object('ok',false,'erreur','Indiquez ce qui est commandé'); end if;
  if p ? 'id' and coalesce(p->>'id','') <> '' then
    update map_precommandes set
      client_nom = left(p->>'client_nom',120), client_tel = v_tel, contenu = left(p->>'contenu',1000),
      retrait = nullif(p->>'retrait','')::date, heure = left(p->>'heure',40),
      statut = coalesce(nullif(p->>'statut',''), statut),
      rappel_envoye = case when nullif(p->>'retrait','')::date is distinct from retrait then false else rappel_envoye end
    where id = (p->>'id')::uuid and compte_cle = p_cle returning * into r;
  else
    insert into map_precommandes(compte_cle, client_nom, client_tel, contenu, retrait, heure, source)
    values (p_cle, left(p->>'client_nom',120), v_tel, left(p->>'contenu',1000), nullif(p->>'retrait','')::date, left(p->>'heure',40), 'manuel')
    returning * into r;
  end if;
  if r.id is null then return jsonb_build_object('ok',false,'erreur','Précommande introuvable'); end if;
  if v_tel is not null then
    insert into map_clients_commerce(compte_cle, nom, tel, source) values (p_cle, left(p->>'client_nom',120), v_tel, 'precommande')
    on conflict (compte_cle, tel) do update set nom = coalesce(map_clients_commerce.nom, excluded.nom);
  end if;
  return jsonb_build_object('ok',true,'precommande', to_jsonb(r) - 'compte_cle');
end $$;

-- ===== Clients =====
create or replace function public.map_com_clients(p_cle text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not map_com_compte_ok(p_cle) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(c) - 'compte_cle' order by c.cree_le desc)
    from map_clients_commerce c where c.compte_cle = p_cle), '[]'::jsonb);
end $$;

create or replace function public.map_com_client_sauver(p_cle text, p jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_tel text := map_tel_e164(p->>'tel'); r map_clients_commerce;
begin
  if not map_com_compte_ok(p_cle) then return jsonb_build_object('ok',false,'erreur','Compte introuvable'); end if;
  if v_tel is null then return jsonb_build_object('ok',false,'erreur','Numéro de portable invalide'); end if;
  insert into map_clients_commerce(compte_cle, nom, tel, email, note, source)
  values (p_cle, left(p->>'nom',120), v_tel, left(p->>'email',160), left(p->>'note',500), coalesce(nullif(p->>'source',''),'manuel'))
  on conflict (compte_cle, tel) do update set nom = coalesce(nullif(excluded.nom,''), map_clients_commerce.nom),
    email = coalesce(nullif(excluded.email,''), map_clients_commerce.email), note = coalesce(nullif(excluded.note,''), map_clients_commerce.note)
  returning * into r;
  return jsonb_build_object('ok',true,'client', to_jsonb(r) - 'compte_cle');
end $$;

create or replace function public.map_com_client_supprimer(p_cle text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  delete from map_clients_commerce where id = p_id and compte_cle = p_cle;
  return jsonb_build_object('ok',true);
end $$;

-- Inscription d'un client depuis le QR code affiché en boutique (page publique)
create or replace function public.map_com_client_inscrire(p_cle text, p_nom text, p_tel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_tel text := map_tel_e164(p_tel); n text;
begin
  if not map_com_compte_ok(p_cle) then return jsonb_build_object('ok',false,'erreur','Boutique introuvable'); end if;
  if v_tel is null then return jsonb_build_object('ok',false,'erreur','Numéro de portable invalide'); end if;
  if (select count(*) from map_clients_commerce where compte_cle = p_cle and cree_le > now() - interval '1 hour' and source = 'qr') >= 60 then
    return jsonb_build_object('ok',false,'erreur','Trop d''inscriptions, réessayez plus tard'); end if;
  insert into map_clients_commerce(compte_cle, nom, tel, source) values (p_cle, left(p_nom,120), v_tel, 'qr')
  on conflict (compte_cle, tel) do update set desinscrit = false, nom = coalesce(nullif(excluded.nom,''), map_clients_commerce.nom);
  select coalesce(etat->'co'->>'name', nom) into n from map_comptes where cle = p_cle;
  return jsonb_build_object('ok',true,'boutique', n);
end $$;

create or replace function public.map_com_boutique_nom(p_cle text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('nom', coalesce(etat->'co'->>'name', nom)) from map_comptes where cle = p_cle and coalesce(arrete,false) = false
$$;

revoke all on function public.map_com_precommandes(text), public.map_com_precommande_sauver(text,jsonb),
  public.map_com_clients(text), public.map_com_client_sauver(text,jsonb), public.map_com_client_supprimer(text,uuid),
  public.map_com_client_inscrire(text,text,text), public.map_com_boutique_nom(text), public.map_com_compte_ok(text) from public;
grant execute on function public.map_com_precommandes(text), public.map_com_precommande_sauver(text,jsonb),
  public.map_com_clients(text), public.map_com_client_sauver(text,jsonb), public.map_com_client_supprimer(text,uuid),
  public.map_com_client_inscrire(text,text,text), public.map_com_boutique_nom(text) to anon, authenticated;

-- Désinscription des SMS (lien « Stop SMS » en bas de chaque envoi groupé)
create or replace function public.map_com_client_desinscrire(p_cle text, p_tel text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_tel text := map_tel_e164(p_tel);
begin
  if v_tel is null then return jsonb_build_object('ok',false,'erreur','Numéro de portable invalide'); end if;
  update map_clients_commerce set desinscrit = true where compte_cle = p_cle and map_clients_commerce.tel = v_tel;
  return jsonb_build_object('ok',true);
end $$;
revoke all on function public.map_com_client_desinscrire(text,text) from public;
grant execute on function public.map_com_client_desinscrire(text,text) to anon, authenticated;
