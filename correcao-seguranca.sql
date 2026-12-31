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
