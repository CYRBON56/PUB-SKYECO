-- Réserve de numéros de la secrétaire téléphonique Mon Assistant Pro (déjà appliqué le 29/11/2026)
create table if not exists public.map_numeros (
  numero text primary key,
  twilio_sid text,
  statut text not null default 'libre' check (statut in ('libre','essai','abonne','quarantaine','hors_service')),
  compte_cle text unique references public.map_comptes(cle) on delete set null,
  attribue_le timestamptz,
  libere_le timestamptz,
  ancien_compte_cle text,
  note text,
  cree_le timestamptz not null default now()
);
alter table public.map_numeros enable row level security;
-- Ajouter un numéro acheté chez Twilio :
-- insert into map_numeros(numero) values ('+33XXXXXXXXX');
