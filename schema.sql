-- =====================================================================
-- Next Dispara — Banco de dados (Supabase / PostgreSQL)
-- =====================================================================
-- Como usar: no Supabase, abra "SQL Editor", cole este arquivo inteiro
-- e clique em "Run". Pode rodar de novo sem duplicar os planos.
--
-- Regras que este banco protege:
--  * Campanhas ILIMITADAS em todos os planos. O limite é só de números
--    de disparo por dia, somando todas as campanhas da área.
--  * Teste grátis: 3 dias, 100 números por dia, sem cartão.
--  * Capacidade total: no máximo 50 números remetentes conectados
--    somando todas as empresas.
--  * Quem responde SAIR fica bloqueado das próximas campanhas.
--  * A área do administrador é exclusiva da DONA. Isso é garantido aqui
--    no servidor (políticas RLS), não só escondendo botão na tela.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Empresas (cada cliente tem a sua área separada)
-- ---------------------------------------------------------------------
create table if not exists public.empresas (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null,
  status      text not null default 'teste'
              check (status in ('teste','ativa','pausada','bloqueada')),
  criado_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Perfis de usuário (ligado ao login do Supabase Auth)
-- papel: 'dona' (administradora da plataforma) ou 'cliente'
-- ---------------------------------------------------------------------
create table if not exists public.perfis (
  id          uuid primary key,               -- id do usuário no Supabase Auth
  empresa_id  uuid references public.empresas(id) on delete cascade,
  nome        text,
  papel       text not null default 'cliente' check (papel in ('dona','cliente')),
  criado_em   timestamptz not null default now()
);

-- Funções de apoio para as políticas de segurança (RLS)
create or replace function public.eh_dona()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'dona');
$$;

create or replace function public.minha_empresa()
returns uuid language sql stable security definer set search_path = public as $$
  select empresa_id from public.perfis where id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- Planos e pacotes (tabela definida pela Nex em 25/12/2026)
-- Cliente escolhe OU plano mensal OU pacote diário: separados, não somam.
-- Mensais (Básico/Profissional): diferença por RECURSOS. O limite diário
--   dos mensais ainda NÃO foi definido, por isso limite_dia fica nulo
--   (sem trava do plano; no envio real vale o limite liberado pela Meta).
-- Pacotes diários: limite_dia = volume de números daquele dia.
-- ---------------------------------------------------------------------
create table if not exists public.planos (
  id          text primary key,
  nome        text not null,
  preco       numeric(10,2),
  periodo     text not null check (periodo in ('dia','mes','teste')),
  limite_dia  integer,
  ativo       boolean not null default true
);

insert into public.planos (id, nome, preco, periodo, limite_dia) values
  ('teste',        'Teste grátis', 0,      'teste', 100),   -- 3 dias, 100 números/dia, sem cartão
  ('basico',       'Básico',       99.00,  'mes',   null),  -- R$ 99/mês: disparo em massa, importação por planilha/CSV, personalização básica, agendamento, relatório de envios
  ('profissional', 'Profissional', 139.00, 'mes',   null),  -- R$ 139/mês: tudo do Básico + nome do contato, segmentação, múltiplas campanhas, relatórios de desempenho, listas, suporte prioritário
  ('pacote-1000',  'Pacote diário — até 1.000 números',  10.90, 'dia', 1000),
  ('pacote-3000',  'Pacote diário — até 3.000 números',  30.90, 'dia', 3000),
  ('pacote-5000',  'Pacote diário — até 5.000 números',  50.90, 'dia', 5000),
  ('pacote-10000', 'Pacote diário — até 10.000 números', 90.90, 'dia', 10000)
on conflict (id) do update
  set nome = excluded.nome, preco = excluded.preco,
      periodo = excluded.periodo, limite_dia = excluded.limite_dia,
      ativo = true;
-- Em todos os planos e pacotes: campanhas ilimitadas e tarifa da Meta cobrada à parte.

-- ---------------------------------------------------------------------
-- Assinaturas (qual plano cada empresa está usando)
-- ---------------------------------------------------------------------
create table if not exists public.assinaturas (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  plano_id              text not null references public.planos(id),
  status                text not null default 'teste'
                        check (status in ('teste','ativa','pendente','pausada','cancelada')),
  inicio                timestamptz not null default now(),
  vencimento            timestamptz,
  teste_termina_em      timestamptz,  -- fim dos 3 dias do teste grátis
  mercado_pago_ref      text,         -- referência da assinatura no Mercado Pago (sem segredo)
  criado_em             timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Cobranças (histórico; NUNCA guardar dados de cartão aqui)
-- ---------------------------------------------------------------------
create table if not exists public.cobrancas (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  plano_id              text references public.planos(id),
  valor                 numeric(10,2) not null,
  forma                 text check (forma in ('pix','cartao','boleto','manual')),
  status                text not null default 'pendente'
                        check (status in ('pendente','aprovada','recusada','vencida')),
  mercado_pago_id       text,         -- id do pagamento no Mercado Pago (sem segredo)
  criado_em             timestamptz not null default now(),
  pago_em               timestamptz
);

-- ---------------------------------------------------------------------
-- Números remetentes conectados (WhatsApp oficial de cada empresa)
-- Trava: no máximo 50 no total da plataforma (todas as empresas).
-- ---------------------------------------------------------------------
create table if not exists public.numeros_remetentes (
  id                    uuid primary key default gen_random_uuid(),
  empresa_id            uuid not null references public.empresas(id) on delete cascade,
  telefone              text not null,          -- só dígitos, com país e DDD
  nome_exibicao         text,
  phone_number_id       text,                   -- id do número na Meta (não é segredo)
  limite_meta_dia       integer,                -- faixa atual liberada pela Meta (250, 2000, ...)
  ativo                 boolean not null default true,
  criado_em             timestamptz not null default now(),
  unique (telefone)
);

create or replace function public.trava_50_numeros()
returns trigger language plpgsql as $$
begin
  if (select count(*) from public.numeros_remetentes where ativo) >= 50 then
    raise exception 'Capacidade máxima atingida: 50 números remetentes conectados na plataforma.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_trava_50_numeros on public.numeros_remetentes;
create trigger trg_trava_50_numeros
  before insert on public.numeros_remetentes
  for each row execute function public.trava_50_numeros();

-- ---------------------------------------------------------------------
-- Contatos (quem recebe; precisam ter autorizado)
-- ---------------------------------------------------------------------
create table if not exists public.contatos (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  nome                text,
  telefone            text not null,            -- só dígitos, com país e DDD
  etiqueta            text,
  origem_autorizacao  text not null,            -- de onde veio a autorização (obrigatório)
  bloqueado_sair      boolean not null default false,  -- respondeu SAIR
  criado_em           timestamptz not null default now(),
  unique (empresa_id, telefone)
);

-- ---------------------------------------------------------------------
-- Modelos de mensagem (texto + imagem opcional JPG/PNG até 5 MB)
-- No envio real, o modelo precisa estar aprovado pela Meta;
-- a imagem vai como cabeçalho de mídia do modelo aprovado.
-- ---------------------------------------------------------------------
create table if not exists public.modelos_mensagem (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  nome                text not null,
  texto               text not null,
  imagem_url          text,                     -- imagem guardada no Supabase Storage
  nome_modelo_meta    text,                     -- nome do modelo aprovado na Meta
  status_meta         text not null default 'rascunho'
                      check (status_meta in ('rascunho','em_analise','aprovado','recusado')),
  criado_em           timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Campanhas (quantidade ILIMITADA em todos os planos)
-- ---------------------------------------------------------------------
create table if not exists public.campanhas (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  modelo_id           uuid references public.modelos_mensagem(id),
  numero_remetente_id uuid references public.numeros_remetentes(id),
  nome                text not null,
  status              text not null default 'rascunho'
                      check (status in ('rascunho','enviando','concluida','pausada')),
  modo_teste          boolean not null default true,  -- true = nada sai de verdade
  criado_em           timestamptz not null default now()
);

-- Destinatários de cada campanha (fila: excedente espera o dia seguinte)
create table if not exists public.campanha_destinatarios (
  id                  uuid primary key default gen_random_uuid(),
  campanha_id         uuid not null references public.campanhas(id) on delete cascade,
  contato_id          uuid not null references public.contatos(id) on delete cascade,
  status              text not null default 'na_fila'
                      check (status in ('na_fila','enviado','entregue','lido','falhou','bloqueado')),
  enviado_em          timestamptz,
  unique (campanha_id, contato_id)
);

-- ---------------------------------------------------------------------
-- Respostas dos clientes (SAIR bloqueia o contato automaticamente)
-- ---------------------------------------------------------------------
create table if not exists public.respostas (
  id                  uuid primary key default gen_random_uuid(),
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  contato_id          uuid references public.contatos(id),
  telefone            text not null,
  texto               text not null,
  recebido_em         timestamptz not null default now()
);

create or replace function public.bloqueia_quem_responde_sair()
returns trigger language plpgsql as $$
begin
  if upper(trim(new.texto)) = 'SAIR' then
    update public.contatos
       set bloqueado_sair = true
     where empresa_id = new.empresa_id and telefone = new.telefone;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_bloqueia_sair on public.respostas;
create trigger trg_bloqueia_sair
  after insert on public.respostas
  for each row execute function public.bloqueia_quem_responde_sair();

-- ---------------------------------------------------------------------
-- Uso diário por área (é isto que conta contra o limite do plano:
-- soma dos números disparados no dia em TODAS as campanhas)
-- ---------------------------------------------------------------------
create table if not exists public.uso_diario (
  empresa_id          uuid not null references public.empresas(id) on delete cascade,
  dia                 date not null default current_date,
  numeros_disparados  integer not null default 0,
  primary key (empresa_id, dia)
);

-- =====================================================================
-- Segurança (RLS): cada empresa só enxerga os próprios dados.
-- A dona enxerga e administra tudo. Cliente NUNCA vê dados de outra
-- empresa nem a área do administrador.
-- =====================================================================
alter table public.empresas               enable row level security;
alter table public.perfis                 enable row level security;
alter table public.planos                 enable row level security;
alter table public.assinaturas            enable row level security;
alter table public.cobrancas              enable row level security;
alter table public.numeros_remetentes     enable row level security;
alter table public.contatos               enable row level security;
alter table public.modelos_mensagem       enable row level security;
alter table public.campanhas              enable row level security;
alter table public.campanha_destinatarios enable row level security;
alter table public.respostas              enable row level security;
alter table public.uso_diario             enable row level security;

-- Planos: todo mundo pode ler (página de vendas); só a dona altera.
drop policy if exists planos_leitura on public.planos;
create policy planos_leitura on public.planos for select using (true);
drop policy if exists planos_dona on public.planos;
create policy planos_dona on public.planos for all
  using (public.eh_dona()) with check (public.eh_dona());

-- Empresas: cliente vê a própria; dona vê e administra todas.
drop policy if exists empresas_acesso on public.empresas;
create policy empresas_acesso on public.empresas for all
  using (public.eh_dona() or id = public.minha_empresa())
  with check (public.eh_dona() or id = public.minha_empresa());

-- Perfis: cada um vê o próprio; dona vê todos.
drop policy if exists perfis_acesso on public.perfis;
create policy perfis_acesso on public.perfis for all
  using (public.eh_dona() or id = auth.uid())
  with check (public.eh_dona() or id = auth.uid());

-- Tabelas da empresa: dono da área ou dona da plataforma.
do $$
declare t text;
begin
  foreach t in array array[
    'assinaturas','cobrancas','numeros_remetentes','contatos',
    'modelos_mensagem','campanhas','respostas','uso_diario'
  ] loop
    execute format('drop policy if exists %I on public.%I', t || '_acesso', t);
    execute format(
      'create policy %I on public.%I for all
         using (public.eh_dona() or empresa_id = public.minha_empresa())
         with check (public.eh_dona() or empresa_id = public.minha_empresa())',
      t || '_acesso', t);
  end loop;
end $$;

-- Destinatários: acesso pela campanha da própria empresa (ou dona).
drop policy if exists destinatarios_acesso on public.campanha_destinatarios;
create policy destinatarios_acesso on public.campanha_destinatarios for all
  using (public.eh_dona() or exists (
    select 1 from public.campanhas c
    where c.id = campanha_id and c.empresa_id = public.minha_empresa()))
  with check (public.eh_dona() or exists (
    select 1 from public.campanhas c
    where c.id = campanha_id and c.empresa_id = public.minha_empresa()));

-- =====================================================================
-- Depois de rodar este arquivo:
-- 1. Crie o seu usuário em Authentication > Users (e-mail e senha seus).
-- 2. Rode o comando abaixo trocando pelo seu e-mail, para você virar
--    a DONA (administradora) da plataforma:
--
--    insert into public.perfis (id, nome, papel)
--    select id, 'Nex', 'dona' from auth.users where email = 'SEU-EMAIL-AQUI'
--    on conflict (id) do update set papel = 'dona';
-- =====================================================================

-- =====================================================================
-- ATUALIZAÇÃO DA TABELA DE PREÇOS (25/12/2026) — para banco JÁ criado
-- =====================================================================
-- Se o seu Supabase já foi criado com a tabela antiga, você NÃO precisa
-- rodar o arquivo inteiro de novo: copie só este bloco (da linha
-- "insert into public.planos" até o fim), cole no SQL Editor e clique
-- em "Run". Pode rodar mais de uma vez, sem duplicar nada.
-- Os planos antigos são só DESATIVADOS (ativo = false), não apagados,
-- para não quebrar assinaturas/cobranças que já apontem para eles.
-- =====================================================================
insert into public.planos (id, nome, preco, periodo, limite_dia) values
  ('teste',        'Teste grátis', 0,      'teste', 100),
  ('basico',       'Básico',       99.00,  'mes',   null),
  ('profissional', 'Profissional', 139.00, 'mes',   null),
  ('pacote-1000',  'Pacote diário — até 1.000 números',  10.90, 'dia', 1000),
  ('pacote-3000',  'Pacote diário — até 3.000 números',  30.90, 'dia', 3000),
  ('pacote-5000',  'Pacote diário — até 5.000 números',  50.90, 'dia', 5000),
  ('pacote-10000', 'Pacote diário — até 10.000 números', 90.90, 'dia', 10000)
on conflict (id) do update
  set nome = excluded.nome, preco = excluded.preco,
      periodo = excluded.periodo, limite_dia = excluded.limite_dia,
      ativo = true;

-- Desativa os planos da tabela antiga (seguro: não apaga histórico).
update public.planos
   set ativo = false
 where id in ('diario', 'mensal', 'premium', 'premium-plus', 'enterprise');

-- (Opcional, só se quiser apagar de vez os antigos que NINGUÉM usa.
--  Descomente as 4 linhas abaixo apenas depois de conferir que está
--  tudo certo. Se alguma assinatura/cobrança usar o plano, ele fica.)
-- delete from public.planos p
--  where p.id in ('diario', 'mensal', 'premium', 'premium-plus', 'enterprise')
--    and not exists (select 1 from public.assinaturas a where a.plano_id = p.id)
--    and not exists (select 1 from public.cobrancas c where c.plano_id = p.id);

-- Next Dispara: correção de segurança e cadastro. Pode rodar mais de uma vez.
begin;

alter table public.perfis add column if not exists telefone text;

-- Cliente só LÊ estas tabelas; só a dona (ou o servidor) altera.
do $$
declare t text; filtro text;
begin
  foreach t in array array['empresas','perfis','assinaturas','cobrancas','uso_diario','numeros_remetentes'] loop
    filtro := case t when 'empresas' then 'id = public.minha_empresa()'
                     when 'perfis' then 'id = auth.uid()'
                     else 'empresa_id = public.minha_empresa()' end;
    execute format('drop policy if exists %I on public.%I', t || '_acesso', t);
    execute format('drop policy if exists %I on public.%I', t || '_ler', t);
    execute format('drop policy if exists %I on public.%I', t || '_dona', t);
    execute format('create policy %I on public.%I for select using (public.eh_dona() or %s)', t || '_ler', t, filtro);
    execute format('create policy %I on public.%I for all using (public.eh_dona()) with check (public.eh_dona())', t || '_dona', t);
  end loop;
end $$;

-- Única forma de um cliente criar a própria área: sempre começa em teste.
create or replace function public.cadastrar_empresa(p_nome text, p_empresa text, p_telefone text, p_plano text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_empresa uuid;
begin
  if auth.uid() is null then raise exception 'Faça login para cadastrar.'; end if;
  select empresa_id into v_empresa from perfis where id = auth.uid();
  if found then return v_empresa; end if;

  insert into empresas (nome) values (coalesce(nullif(trim(p_empresa), ''), 'Minha empresa'))
    returning id into v_empresa;
  insert into perfis (id, empresa_id, nome, telefone, papel)
    values (auth.uid(), v_empresa, p_nome, p_telefone, 'cliente');
  -- o plano escolhido (p_plano) só vale depois do pagamento
  insert into assinaturas (empresa_id, plano_id, status, teste_termina_em)
    values (v_empresa, 'teste', 'teste', now() + interval '3 days');
  return v_empresa;
end $$;
revoke all on function public.cadastrar_empresa(text,text,text,text) from public, anon;
grant execute on function public.cadastrar_empresa(text,text,text,text) to authenticated;

-- A trava de 50 números passa a contar a plataforma inteira.
alter function public.trava_50_numeros() security definer set search_path = public;

commit;

-- Confira: aqui deve aparecer SOMENTE o seu usuário.
select u.email, p.papel from public.perfis p join auth.users u on u.id = p.id where p.papel = 'dona';
